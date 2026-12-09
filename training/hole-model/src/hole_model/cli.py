"""hole-model convert, train (from scratch, to ONNX and scores.json) and score (a label set)."""

import argparse
import copy
import json
import math
import platform
import subprocess
import sys
from collections.abc import Callable, Iterator, Sequence
from dataclasses import dataclass
from fractions import Fraction
from importlib.metadata import version
from pathlib import Path
from typing import cast

import numpy as np
import numpy.typing as npt
import torch
from PIL import Image

from hole_model.dhash import hash_holdout
from hole_model.export import OPSET, export
from hole_model.net import (
    BASE_WIDTHS,
    HOLE_PX,
    STRIDE,
    HoleNet,
    focal_loss,
    height_width,
    input_array,
    loss_mask,
    run,
    target,
)
from hole_model.real_photos import write
from hole_model.scoring import THRESHOLDS, Heat, best, onnx_heat, score, single_thread_session, sweep
from hole_model.splits import (
    DATA_CLASSES,
    SYNTHETIC,
    Photo,
    SplitError,
    read_input_list,
    read_label_set,
    read_photo,
)

WEB_RUNTIME = ("onnxruntime-web", "1.31.1")
PRODUCER = "RangeFoundry/workbench training/hole-model"
PROJECT = Path(__file__).parents[2]
MAX_PARITY = 1e-5
MAX_ONNX_BYTES = 1 << 20
# the chance of each flip of a training batch
FLIP = 0.5
LOG_EVERY = 100


Sample = tuple[npt.NDArray[np.uint8], npt.NDArray[np.float32], npt.NDArray[np.float32]]


class Args(argparse.Namespace):
    """The parsed arguments of every subcommand; argparse sets those of the one that runs."""

    command: str = ""
    inputs: Path = Path()
    out: Path = Path()
    check: bool = False
    seed: int = 0
    steps: int = 0
    batch: int = 0
    crop: int = 0
    lr: float = 0.0
    widths: tuple[int, ...] = BASE_WIDTHS
    sweep_photos: int = 0
    real_share: float = 0.0
    real_scale_jitter: bool = False
    eval_every: int = 0
    patience: int = 0
    labels: Path = Path()
    posts: Path = Path()
    holdout: Sequence[Path] = ()
    validation_share: float = 0.0
    model: Path = Path()
    threshold: float = 0.0
    believed: float = 1.0


def training_sample(p: Photo, rgb: npt.NDArray[np.uint8], crop: int, hole_px: float = HOLE_PX) -> Sample:
    """Image, target and loss mask; a real photo is scaled so its hole shows at `hole_px` (the working size)."""
    holes, masked = p.holes, p.masked
    if p.data != SYNTHETIC:
        f = hole_px / p.diameter
        im = Image.fromarray(rgb)
        rgb = np.asarray(im.resize((round(im.width * f), round(im.height * f)), Image.Resampling.LANCZOS))
        holes, masked = (holes + 0.5) * f - 0.5, masked * f
    h, w = height_width(rgb)
    # a photo smaller than the crop is edge-padded, and the padding is masked out of the loss
    rgb = np.pad(rgb, ((0, max(0, crop - h)), (0, max(0, crop - w)), (0, 0)), mode="edge")
    padded = height_width(rgb)
    heat = target(holes, hole_px if p.data != SYNTHETIC else p.diameter, *padded)
    mask = loss_mask(masked, *padded)
    mask[(h + 1) // STRIDE :] = 0
    mask[:, (w + 1) // STRIDE :] = 0
    return rgb, heat, mask


def torch_heat(net: HoleNet) -> Heat:
    def heat(x: npt.NDArray[np.float32]) -> npt.NDArray[np.float32]:
        with torch.no_grad():
            return np.asarray(run(net, torch.as_tensor(x))[0, 0].numpy(), np.float32)

    return heat


def f1(r: dict[str, float]) -> float:
    return 2 * r["recall"] * r["precision"] / max(1e-9, r["recall"] + r["precision"])


def real_counts(batch: int, share: float) -> Iterator[int]:
    """Real photos per step; the fraction of `batch * share` carries over, so a small share still draws real ones."""
    # exact: the share as the fraction it stands for (0.7 is 7/10), so 180 * 0.7 stays 126 at every step
    per_step, drawn, step = batch * Fraction(share).limit_denominator(10**6), 0, 0
    while True:
        step += 1
        total = math.floor(step * per_step)
        yield total - drawn
        drawn = total


@dataclass(frozen=True)
class TrainingSet:
    """The training photos, their prepared samples and which of them are synthetic or real."""

    photos: list[Photo]
    samples: list[Sample]
    # with a jittered scale, the photo of each real sample, scaled anew at every draw
    real_rgb: dict[int, npt.NDArray[np.uint8]]
    synthetic: list[int]
    real: list[int]

    def picks(self, size: int, n_real: int, rng: np.random.Generator) -> list[int]:
        """`size - n_real` synthetic and `n_real` real photos, drawn with replacement."""
        picks = _draw(self.synthetic, size - n_real, rng) if n_real < size else []
        if n_real:
            picks += _draw(self.real, n_real, rng)
        return picks

    def sample(self, i: int, crop: int, rng: np.random.Generator) -> Sample:
        """Sample `i` cut to a random `crop` px square."""
        if i in self.real_rgb:
            # the synthetic photos' hole sizes: half to twice the working size, uniformly
            hole_px = HOLE_PX * rng.uniform(0.5, 2.0)
            image, heat, mask = training_sample(self.photos[i], self.real_rgb[i], crop, hole_px)
        else:
            image, heat, mask = self.samples[i]
        h, w = height_width(image)
        # even offsets keep the crop on the stride-2 grid of the target
        y, x = (int(rng.integers(0, (n - crop) // STRIDE + 1)) * STRIDE for n in (h, w))
        c = crop // STRIDE
        return (
            image[y : y + crop, x : x + crop],
            heat[y // STRIDE : y // STRIDE + c, x // STRIDE : x // STRIDE + c],
            mask[y // STRIDE : y // STRIDE + c, x // STRIDE : x // STRIDE + c],
        )


def _draw(indices: list[int], count: int, rng: np.random.Generator) -> list[int]:
    return [indices[i] for i in cast("list[int]", rng.integers(0, len(indices), count).tolist())]


def training_set(photos: list[Photo], args: Args) -> TrainingSet:
    real = [i for i, p in enumerate(photos) if p.data != SYNTHETIC]
    return TrainingSet(
        photos,
        [training_sample(p, read_photo(p), args.crop) for p in photos],
        {i: read_photo(photos[i]) for i in real} if args.real_scale_jitter else {},
        [i for i, p in enumerate(photos) if p.data == SYNTHETIC],
        real,
    )


def tensors(samples: list[Sample], rng: np.random.Generator) -> tuple[torch.Tensor, torch.Tensor, torch.Tensor]:
    """Images, targets and loss masks of a batch, flipped and transposed at random."""
    xb = torch.as_tensor(np.stack([s[0] for s in samples])).permute(0, 3, 1, 2).float() / 255
    tb = torch.as_tensor(np.stack([s[1] for s in samples]))[:, None]
    mb = torch.as_tensor(np.stack([s[2] for s in samples]))[:, None]
    if rng.random() < FLIP:
        xb, tb, mb = xb.flip(3), tb.flip(3), mb.flip(3)
    if rng.random() < FLIP:
        xb, tb, mb = xb.transpose(2, 3), tb.transpose(2, 3), mb.transpose(2, 3)
    return xb, tb, mb


@dataclass
class BestNet:
    """The net state of the best validation F1 score so far, its step and the checks since."""

    state: dict[str, torch.Tensor]
    step: int
    f1: float = -1.0
    waited: int = 0

    def check(self, net: HoleNet, validation: list[Photo], step: int) -> None:
        _ = net.eval()
        current = f1(best(score(torch_heat(net), validation, THRESHOLDS)))
        _ = net.train()
        print(f"step {step} validation F1 {current:.4f}", flush=True)
        if current > self.f1:
            self.f1, self.state, self.waited, self.step = current, copy.deepcopy(net.state_dict()), 0, step
        else:
            self.waited += 1


def train_net(photos: list[Photo], validation: list[Photo], args: Args) -> tuple[HoleNet, dict[str, int]]:
    """The net of the best validation F1 score, checked every `eval_every` steps, and the steps it ran and kept."""
    data = training_set(photos, args)
    quota = real_counts(args.batch, args.real_share)
    net = HoleNet(args.widths)
    opt = torch.optim.AdamW(net.parameters(), args.lr, weight_decay=1e-4)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, args.lr, total_steps=args.steps, pct_start=0.1)
    rng = np.random.default_rng(args.seed)
    _ = net.train()
    running = 0.0
    kept = BestNet(copy.deepcopy(net.state_dict()), args.steps)
    steps = args.steps
    for step in range(1, args.steps + 1):
        n_real = args.batch if not data.synthetic else next(quota) if data.real else 0
        samples = [data.sample(i, args.crop, rng) for i in data.picks(args.batch, n_real, rng)]
        xb, tb, mb = tensors(samples, rng)
        loss = focal_loss(run(net, xb), tb, mb)
        opt.zero_grad()
        # torch leaves the types of these two signatures partly open
        loss.backward()  # pyright: ignore[reportUnknownMemberType, reportUnusedCallResult]
        opt.step()  # pyright: ignore[reportUnknownMemberType, reportUnusedCallResult]
        sched.step()
        running += loss.item()
        if step % LOG_EVERY == 0:
            print(f"step {step} loss {running / LOG_EVERY:.4f}", flush=True)
            running = 0.0
        if args.eval_every and (step % args.eval_every == 0 or step == args.steps):
            kept.check(net, validation, step)
            if kept.waited >= args.patience:
                steps = step
                break
    if args.eval_every:
        _ = net.load_state_dict(kept.state)
    return net, {"steps": steps, "bestStep": kept.step}


def git_commit(project: Path) -> str:
    """The commit of the project, with "-dirty" when anything in its folder (lockfile and inputs too) is uncommitted."""
    # git from PATH, as the developer who trains runs it
    head = subprocess.run(["git", "rev-parse", "HEAD"], cwd=project, capture_output=True, text=True, check=True)  # noqa: S607
    dirty = subprocess.run(
        ["git", "status", "--porcelain", "--", "."],  # noqa: S607
        cwd=project,
        capture_output=True,
        text=True,
        check=True,
    )
    return head.stdout.strip() + ("-dirty" if dirty.stdout.strip() else "")


def limit_failures(parity: float, onnx_bytes: int) -> list[str]:
    """The acceptance limits the exported model misses."""
    failures: list[str] = []
    if not math.isfinite(parity) or parity > MAX_PARITY:
        failures.append(f"ONNX Runtime differs from PyTorch by {parity:.1e}, more than {MAX_PARITY:.0e}")
    if onnx_bytes > MAX_ONNX_BYTES:
        failures.append(f"the ONNX file has {onnx_bytes} bytes, more than {MAX_ONNX_BYTES}")
    return failures


def train(args: Args) -> None:
    torch.set_num_threads(1)
    torch.use_deterministic_algorithms(mode=True)
    _ = torch.manual_seed(args.seed)  # pyright: ignore[reportUnknownMemberType]
    if not 0 <= args.real_share <= 1:
        raise SplitError("--real-share is a fraction from 0 to 1")
    splits, label_sets = read_input_list(args.inputs)
    counts = {
        s: {
            "photos": len(ps),
            "scored": sum(p.scored for p in ps),
            "data": {c: n for c in DATA_CLASSES if (n := sum(p.data == c for p in ps))},
        }
        for s, ps in splits.items()
        if s != "holdout"
    }
    if args.check:
        print(json.dumps(counts))
        return
    del splits["holdout"]
    validation = [p for p in splits["validation"] if p.scored]
    if not validation:
        raise SplitError("the threshold needs a validation split")
    net, kept = train_net([p for p in splits["train"] if p.scored], validation, args)
    args.out.mkdir(parents=True, exist_ok=True)
    onnx_path = args.out / "hole-model.onnx"
    # a run that fails after the export must not leave the scores of an earlier model next to the new one
    (args.out / "scores.json").unlink(missing_ok=True)
    parity = export(net, onnx_path, input_array(read_photo(validation[0])))
    heat = onnx_heat(single_thread_session(str(onnx_path)))
    chosen = best(score(heat, validation, THRESHOLDS))
    test = [p for p in splits["test"] if p.scored]
    scores = {
        "producer": PRODUCER,
        "gitCommit": git_commit(PROJECT),
        "versions": {
            "python": platform.python_version(),
            **{p: version(p) for p in ("torch", "onnx", "onnxruntime", "numpy", "pillow")},
            WEB_RUNTIME[0]: WEB_RUNTIME[1],
        },
        "seeds": {"torch": args.seed, "numpy": args.seed},
        "training": {
            "steps": args.steps,
            "batch": args.batch,
            "crop": args.crop,
            "lr": args.lr,
            "realShare": args.real_share,
            "realScaleJitter": args.real_scale_jitter,
            "earlyStopping": {"evalEvery": args.eval_every, "patience": args.patience, **kept},
        },
        "data": counts,
        "labelSets": label_sets,
        "net": {"widths": list(args.widths), "parameters": sum(p.numel() for p in net.parameters())},
        "onnx": {"file": onnx_path.name, "bytes": onnx_path.stat().st_size, "opset": OPSET},
        "parity": {
            "maxAbsDifference": float(f"{parity:.1e}") if math.isfinite(parity) else None,
            "photo": validation[0].sha256,
        },
        "threshold": chosen["threshold"],
        "validation": chosen,
        **({"test": score(heat, test, [chosen["threshold"]])[0]} if test else {}),
        "wrongSize": {
            "split": "test" if test else "validation",
            "rows": sweep(heat, (test or validation)[: args.sweep_photos], chosen["threshold"]),
        },
    }
    _ = (args.out / "scores.json").write_text(json.dumps(scores, indent=2, allow_nan=False) + "\n")
    print(json.dumps(scores, indent=2))
    failures = limit_failures(parity, onnx_path.stat().st_size)
    for f in failures:
        print(f"hole-model: {f}", file=sys.stderr)
    if failures:
        sys.exit(1)


def convert(args: Args) -> None:
    print(json.dumps(write(args.labels, args.posts, args.holdout, args.out, args.validation_share), indent=2))


def holdout_dhash(args: Args) -> None:
    print(json.dumps(hash_holdout(args.holdout), indent=2))


def score_set(args: Args) -> None:
    heat = onnx_heat(single_thread_session(str(args.model)))
    print(json.dumps(score(heat, read_label_set(args.labels), [args.threshold], args.believed)[0], indent=2))


def _widths(text: str) -> tuple[int, ...]:
    return tuple(int(w) for w in text.split(","))


COMMANDS: dict[str, Callable[[Args], None]] = {
    "train": train,
    "convert": convert,
    "holdout-dhash": holdout_dhash,
    "score": score_set,
}


def main() -> None:
    parser = argparse.ArgumentParser(prog="hole-model")
    sub = parser.add_subparsers(dest="command", required=True)
    t = sub.add_parser("train", help="train from scratch, export ONNX, write scores.json next to it")
    _ = t.add_argument("--inputs", type=Path, required=True, help="input list: label set paths per split")
    _ = t.add_argument("--out", type=Path, default=Path("runs/base"))
    _ = t.add_argument("--check", action="store_true", help="check the input list and exit")
    _ = t.add_argument("--seed", type=int, default=1)
    _ = t.add_argument("--steps", type=int, default=3000)
    _ = t.add_argument("--batch", type=int, default=32)
    _ = t.add_argument("--crop", type=int, default=128)
    _ = t.add_argument("--lr", type=float, default=3e-3)
    _ = t.add_argument("--widths", type=_widths, default=BASE_WIDTHS)
    _ = t.add_argument("--sweep-photos", type=int, default=100)
    _ = t.add_argument("--real-share", type=float, default=0.5, help="share of real photos in each batch")
    _ = t.add_argument(
        "--real-scale-jitter",
        action="store_true",
        help="show the hole of each real photo drawn at a random 8 to 32 px, as the synthetic photos do",
    )
    _ = t.add_argument(
        "--eval-every", type=int, default=500, help="steps between validation checks; 0 keeps the last net"
    )
    _ = t.add_argument(
        "--patience", type=int, default=3, help="validation checks without a better F1 score before a stop"
    )
    c = sub.add_parser("convert", help="real photos: train and validation label sets from merged hole marks")
    _ = c.add_argument("--labels", type=Path, required=True, help="merged hole marks, one JSON row per photo")
    _ = c.add_argument("--posts", type=Path, required=True, help="corpus images.jsonl with the source post per photo")
    _ = c.add_argument(
        "--holdout", type=Path, nargs="+", required=True, help="holdout folders: their photos are dropped"
    )
    _ = c.add_argument("--out", type=Path, required=True)
    _ = c.add_argument(
        "--validation-share", type=float, default=0.2, help="share of source posts in the validation split"
    )
    h = sub.add_parser("holdout-dhash", help="holdout side: store the dHash of each photo in its manifest.json")
    _ = h.add_argument("--holdout", type=Path, nargs="+", required=True, help="holdout folders")
    s = sub.add_parser("score", help="score a label set with an exported net")
    _ = s.add_argument("--model", type=Path, required=True)
    _ = s.add_argument("--labels", type=Path, required=True)
    _ = s.add_argument("--threshold", type=float, required=True)
    _ = s.add_argument("--believed", type=float, default=1.0, help="expected over true hole size")
    args = parser.parse_args(namespace=Args())
    try:
        COMMANDS[args.command](args)
    except SplitError as e:
        print(f"hole-model: {e}", file=sys.stderr)
        sys.exit(2)
