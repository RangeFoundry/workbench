"""Serves a local page for a spot check of checked hole marks.

It shows a fixed random sample of photos, each with its old and corrected marks, and saves an OK or wrong verdict with
a note per photo to a JSON file.

usage: uv run python -m hole_model.review_marks --photos <corpus folder> --marks <marks file> --holdout <folder>...
"""

import argparse
import contextlib
import hashlib
import json
import math
import mimetypes
import random
import secrets
import sys
import threading
import webbrowser
from collections.abc import Callable, Sequence
from datetime import UTC, datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import TypedDict, cast, final, override

from hole_model.dhash import dhash
from hole_model.real_photos import (
    Holdout,
    Hole,
    MarkRow,
    holdout_match,
    read_holdout,
    read_marks,
    read_posts,
    source_post,
)
from hole_model.splits import SplitError, json_object

PROJECT = Path(__file__).resolve().parents[2]
CHECKED = ("correct", "correction")
STRATA = ("no touching hole", "1 to 3 touching holes", "4 or more touching holes")
VERDICTS = ("ok", "wrong")
MAX_BODY = 64 * 1024
MAX_NOTE = 2000
PAGE = Path(__file__).with_name("review_marks.html")
# the most touching holes of the middle stratum
FEW_TOUCHING = 3
SAMPLE_RULE = "equal shares of the checked photos per touching-hole stratum, a short stratum filled from the others"


class Sample(TypedDict):
    size: int
    seed: int
    drawn: str
    strata: dict[str, int]
    photos: list[str]
    marks: str


class Verdict(TypedDict):
    verdict: str
    note: str
    saved: str


class State(TypedDict):
    """The verdict file: the sample it belongs to and the verdicts per photo id."""

    sample: Sample
    verdicts: dict[str, Verdict]


class ReviewError(ValueError):
    """A request or file the review refuses."""


def touching(holes: list[Hole]) -> int:
    """Holes whose nearest other center is closer than the mean diameter of the two."""
    count = 0
    for i, a in enumerate(holes):
        if any(
            math.dist((a["x_px"], a["y_px"]), (b["x_px"], b["y_px"])) < (a["diameter_px"] + b["diameter_px"]) / 2
            for j, b in enumerate(holes)
            if j != i
        ):
            count += 1
    return count


def stratum(row: MarkRow) -> int:
    n = touching(row["holes"])
    return 0 if n == 0 else 1 if n <= FEW_TOUCHING else 2


def draw_sample(rows: list[MarkRow], size: int, seed: int) -> list[MarkRow]:
    """`size` checked photos, an equal share from each touching-hole stratum, drawn with `seed`.

    A stratum short of photos leaves its rest to the others.
    """
    # a sample that its seed repeats, no secret
    rng = random.Random(seed)  # noqa: S311
    pools: list[list[MarkRow]] = [[], [], []]
    for row in sorted(rows, key=lambda r: r["image_sha256"]):
        if row["verdict"] in CHECKED:
            pools[stratum(row)].append(row)
    for pool in pools:
        rng.shuffle(pool)
    shares = [size // 3 + (1 if i < size % 3 else 0) for i in range(3)]
    chosen = [pool[:share] for pool, share in zip(pools, shares, strict=True)]
    rest = [row for pool, share in zip(pools, shares, strict=True) for row in pool[share:]]
    rng.shuffle(rest)
    picked = [row for part in chosen for row in part] + rest[: size - sum(len(part) for part in chosen)]
    rng.shuffle(picked)
    return picked


def outside_holdout(
    rows: list[MarkRow], posts: dict[str, str], holdout: Holdout, photo_dhash: Callable[[MarkRow], int]
) -> list[MarkRow]:
    """The checked rows that match no holdout photo by the keys `convert` drops them by."""
    return [
        r for r in rows if r["verdict"] in CHECKED and not holdout_match(r, source_post(r, posts), holdout, photo_dhash)
    ]


def item(row: MarkRow) -> dict[str, object]:
    """What the page shows of one photo."""
    changes = row.get("changes", {})
    return {
        "id": row["image_sha256"][:12],
        "split": row.get("split"),
        "type": row.get("target_type"),
        "size": [row["width"], row["height"]],
        "touching": touching(row["holes"]),
        "note": row.get("note", ""),
        "old": changes.get("old_holes", []),
        "oldRegions": changes.get("old_regions", []),
        "new": [[h["x_px"], h["y_px"], h["diameter_px"], h["source"]] for h in row["holes"]],
        "unresolved": [r["box_px"] for r in row["masked_regions"]],
        "added": changes.get("added", 0),
        "removed": len(changes.get("removed", [])),
        "moved": len(changes.get("moved", [])),
    }


@final
class Review:
    """The sample, the photos it may serve and the verdict file."""

    def __init__(self, rows: list[MarkRow], photos: Path, out: Path, size: int, seed: int) -> None:
        self.rows = draw_sample(rows, size, seed)
        self.items = [item(r) for r in self.rows]
        self.photos = photos
        self.out = out
        self.lock = threading.Lock()
        ids = [r["image_sha256"][:12] for r in self.rows]
        self.state: State = {
            "sample": {
                "size": len(ids),
                "seed": seed,
                "drawn": f"{SAMPLE_RULE}: {', '.join(STRATA)}",
                "strata": {s: sum(stratum(r) == k for r in self.rows) for k, s in enumerate(STRATA)},
                "photos": ids,
                # the same photos with other marks must not inherit the verdicts
                "marks": hashlib.sha256(json.dumps(self.items, sort_keys=True).encode()).hexdigest(),
            },
            "verdicts": {},
        }
        if out.exists():
            # a verdict file this review wrote; one of another sample fails the comparison below
            saved = cast("State", json.loads(out.read_text()))
            if saved.get("sample") != self.state["sample"]:
                raise ReviewError(f"{out} holds verdicts of another sample or marks; move it or pass another --out")
            self.state["verdicts"] = saved.get("verdicts", {})

    def photo(self, index: int) -> tuple[bytes, str]:
        """The bytes and media type of sample photo `index`, read only from inside the photo folder."""
        path = (self.photos / str(self.rows[index]["image"])).resolve()
        if not path.is_relative_to(self.photos.resolve()):
            raise ReviewError(f"{path} lies outside the photo folder")
        return path.read_bytes(), mimetypes.guess_type(path.name)[0] or "application/octet-stream"

    def save(self, body: bytes) -> None:
        try:
            data = json_object(cast("object", json.loads(body)))
        except json.JSONDecodeError as e:
            raise ReviewError("not JSON") from e
        photo = data.get("id") if data else None
        if data is None or not isinstance(photo, str) or photo not in self.state["sample"]["photos"]:
            raise ReviewError("no photo of the sample")
        verdict = data.get("verdict")
        if not isinstance(verdict, str) or verdict not in VERDICTS:
            raise ReviewError("verdict is ok or wrong")
        note = data.get("note", "")
        if not isinstance(note, str) or len(note) > MAX_NOTE:
            raise ReviewError(f"note is text of at most {MAX_NOTE} characters")
        # the server answers each request in its own thread
        with self.lock:
            self.state["verdicts"][photo] = {
                "verdict": verdict,
                "note": note,
                "saved": datetime.now(UTC).isoformat(timespec="seconds"),
            }
            tmp = self.out.with_suffix(".tmp")
            _ = tmp.write_text(json.dumps(self.state, indent=1) + "\n")
            _ = tmp.replace(self.out)


def answer(review: Review, base: str, path: str) -> tuple[int, bytes, str]:
    """The status, body and media type of a GET of `path`."""
    if path == base:
        return 200, PAGE.read_bytes(), "text/html; charset=utf-8"
    if path == base + "sample.json":
        return 200, json.dumps({**review.state, "items": review.items}).encode(), "application/json"
    index = path[len(base) + 6 :]
    if path.startswith(base + "photo/") and index.isdigit():
        with contextlib.suppress(IndexError, ReviewError, OSError):
            return 200, *review.photo(int(index))
    return 404, b"", "text/plain"


def handler(review: Review, token: str) -> type[BaseHTTPRequestHandler]:
    base = f"/{token}/"

    class Handler(BaseHTTPRequestHandler):
        def send(self, code: int, body: bytes, kind: str) -> None:
            self.send_response(code)
            self.send_header("Content-Type", kind)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Referrer-Policy", "no-referrer")
            self.end_headers()
            _ = self.wfile.write(body)

        def do_GET(self) -> None:
            self.send(*answer(review, base, self.path.split("?")[0]))

        def do_POST(self) -> None:
            length = int(self.headers.get("Content-Length") or 0)
            if self.path != base + "verdict" or not 0 < length <= MAX_BODY:
                self.send(404, b"", "text/plain")
                return
            try:
                review.save(self.rfile.read(length))
            except ReviewError as e:
                self.send(400, str(e).encode(), "text/plain")
                return
            self.send(200, b"{}", "application/json")

        @override
        def log_message(self, format: str, *args: object) -> None:
            pass

    return Handler


class Args(argparse.Namespace):
    """The parsed arguments; the values here are the defaults of the options, which argparse keeps when not given."""

    photos: Path = Path()
    marks: Path = Path()
    holdout: Sequence[Path] = ()
    out: Path = PROJECT / "runs" / "mark-review.json"
    size: int = 30
    seed: int = 57
    port: int = 0
    no_open: bool = False


def main(argv: list[str] | None = None) -> None:
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0] if __doc__ else None)
    _ = p.add_argument(
        "--photos", type=Path, required=True, help="corpus folder that the marks' image paths start from"
    )
    _ = p.add_argument("--marks", type=Path, required=True, help="local marks file, one JSON row per photo")
    _ = p.add_argument(
        "--holdout", type=Path, nargs="+", required=True, help="holdout folders: their photos are left out"
    )
    _ = p.add_argument("--out", type=Path, help="verdict file")
    _ = p.add_argument("--size", type=int, help="photos in the sample")
    _ = p.add_argument("--seed", type=int)
    _ = p.add_argument("--port", type=int, help="default: a free port")
    _ = p.add_argument("--no-open", action="store_true", help="print the address without opening a browser")
    a = p.parse_args(argv, Args())
    if not a.marks.is_file():
        sys.exit(f"{a.marks}: no marks file; pass the local marks file with --marks")
    rows = read_marks(a.marks)
    try:
        rows = outside_holdout(
            rows, read_posts(a.photos / "images.jsonl"), read_holdout(a.holdout), lambda r: dhash(a.photos / r["image"])
        )
    except SplitError as e:
        sys.exit(str(e))
    a.out.parent.mkdir(parents=True, exist_ok=True)
    try:
        review = Review(rows, a.photos, a.out, a.size, a.seed)
    except ReviewError as e:
        sys.exit(str(e))
    token = secrets.token_urlsafe(16)
    server = ThreadingHTTPServer(("127.0.0.1", a.port), handler(review, token))
    url = f"http://127.0.0.1:{server.server_address[1]}/{token}/"
    print(f"{len(review.items)} photos {review.state['sample']['strata']}; verdicts go to {a.out}")
    print(f"open {url}  (Ctrl+C stops)", flush=True)
    if not a.no_open:
        _ = webbrowser.open(url)
    with contextlib.suppress(KeyboardInterrupt):
        server.serve_forever()


if __name__ == "__main__":
    main()
