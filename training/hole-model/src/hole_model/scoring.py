"""Scores an exported net on labeled photos with the label set metric, at the app's working scale."""

import math
from collections.abc import Callable, Sequence

import numpy as np
import numpy.typing as npt
import onnxruntime as ort
from PIL import Image

from hole_model.metric import HoleMatch, Point, correction_stats, corrections, paired_holes
from hole_model.net import HOLE_PX, float32_rows, input_array, peaks
from hole_model.splits import Photo, SplitError, read_photo

THRESHOLDS = (0.2, 0.25, 0.3, 0.35, 0.4, 0.45, 0.5, 0.55, 0.6)
BELIEVED = (0.5, 0.6, 0.75, 1.0, 1.3, 1.6, 2.0)
SPACINGS = ("touching", "close", "isolated")

Heat = Callable[[npt.NDArray[np.float32]], npt.NDArray[np.float32]]


def onnx_heat(session: ort.InferenceSession) -> Heat:
    """The heatmap of one 1 x 3 x H x W input through an ONNX Runtime session."""
    return lambda x: np.asarray(np.squeeze(session.run(None, {"image": x})[0], (0, 1)), np.float32)


def single_thread_session(path: str) -> ort.InferenceSession:
    options = ort.SessionOptions()
    options.intra_op_num_threads = 1
    options.inter_op_num_threads = 1
    return ort.InferenceSession(path, options, providers=["CPUExecutionProvider"])


def find(heat: Heat, rgb: npt.NDArray[np.uint8], diameter: float, threshold: float) -> list[tuple[float, float]]:
    """Hole centers in photo px; the photo is scaled so a hole of `diameter` px shows at the working size."""
    f = HOLE_PX / diameter
    im = Image.fromarray(rgb)
    im = im.resize((max(1, round(im.width * f)), max(1, round(im.height * f))), Image.Resampling.LANCZOS)
    out = heat(input_array(np.asarray(im)))[: (im.height + 1) // 2, : (im.width + 1) // 2]
    return [((x + 0.5) / f - 0.5, (y + 0.5) / f - 0.5) for x, y in peaks(out, threshold)]


def outside(points: Sequence[Point], masked: npt.NDArray[np.float32]) -> list[Point]:
    """The points outside every masked x, y, width, height box, whose holes are unknown."""
    boxes = float32_rows(masked)
    return [(x, y) for x, y in points if not any(bx <= x <= bx + bw and by <= y <= by + bh for bx, by, bw, bh in boxes)]


def spacings(holes: Sequence[Point], diameter: float) -> list[str]:
    """Each hole's spacing by its nearest other hole, as packages/target-recognition/scripts/holdout-gate.mts."""
    out: list[str] = []
    for i, (x, y) in enumerate(holes):
        near = min((math.hypot(ox - x, oy - y) for j, (ox, oy) in enumerate(holes) if j != i), default=math.inf)
        out.append(SPACINGS[0] if near < diameter else SPACINGS[1] if near < 2 * diameter else SPACINGS[2])
    return out


def score(
    heat: Heat, photos: Sequence[Photo], thresholds: Sequence[float], believed: float = 1.0
) -> list[dict[str, float]]:
    """Recall, precision and corrections of the scored photos per threshold, outside the masked boxes.

    `believed` is the expected over the true hole size.
    """
    scored = [p for p in photos if p.scored]
    if not scored:
        raise SplitError("no photo to score: scoring needs at least one photo marked usable and complete")
    matches: list[list[HoleMatch]] = [[] for _ in thresholds]
    hits: list[list[tuple[str, bool]]] = [[] for _ in thresholds]
    for p in scored:
        rgb = read_photo(p)
        holes = [(float(x), float(y)) for x, y in float32_rows(p.holes)]
        # spacing by every labeled hole, as the gate takes it; a masked hole is then left out
        known = [(h, s) for h, s in zip(holes, spacings(holes, p.diameter), strict=True) if outside([h], p.masked)]
        truth = [h for h, _ in known]
        for k, threshold in enumerate(thresholds):
            marks = outside(find(heat, rgb, p.diameter * believed, threshold), p.masked)
            paired = paired_holes(marks, truth, p.diameter)
            matches[k].append(HoleMatch(len(paired), len(marks) - len(paired), len(truth) - len(paired)))
            hits[k] += [(s, i in paired) for i, (_, s) in enumerate(known)]
    return [_result(threshold, m, h) for threshold, m, h in zip(thresholds, matches, hits, strict=True)]


def _result(threshold: float, matches: Sequence[HoleMatch], hits: Sequence[tuple[str, bool]]) -> dict[str, float]:
    """The scores of one threshold; the recall of a spacing is left out when no scored hole has it."""
    matched = sum(m.matched for m in matches)
    false = sum(m.false for m in matches)
    missed = sum(m.missed for m in matches)
    stats = correction_stats([corrections(m) for m in matches])
    return {
        "threshold": threshold,
        "holes": matched + missed,
        "recall": round(matched / max(1, matched + missed), 4),
        "precision": round(matched / max(1, matched + false), 4),
        **{
            f"recall{s.capitalize()}": round(sum(paired for _, paired in of) / len(of), 4)
            for s in SPACINGS
            if (of := [h for h in hits if h[0] == s])
        },
        **{f"corrections{k.capitalize()}": v for k, v in stats.items()},
    }


def best(results: Sequence[dict[str, float]]) -> dict[str, float]:
    """The threshold with the highest F1 score; the lower threshold on a tie."""

    def f1(r: dict[str, float]) -> float:
        return 2 * r["recall"] * r["precision"] / max(1e-9, r["recall"] + r["precision"])

    return max(results, key=f1)


def sweep(heat: Heat, photos: Sequence[Photo], threshold: float) -> list[dict[str, float]]:
    """Scores at a wrong expected hole size: 0.6 means the app expects 0.6 of the true size."""
    return [{"believed": b, **score(heat, photos, [threshold], b)[0]} for b in BELIEVED]
