"""Serves a local page for a spot check of checked hole marks: a fixed random sample of photos, each with its old and
corrected marks, and an OK or wrong verdict with a note per photo, saved to a JSON file.

usage: uv run python -m hole_model.review_marks --photos <corpus folder> --marks <marks file> --holdout <folder>...
"""

import argparse
import contextlib
import hashlib
import json
import math
import mimetypes
import os
import random
import secrets
import sys
import threading
import webbrowser
from collections.abc import Callable
from datetime import UTC, datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

from hole_model.dhash import dhash
from hole_model.real_photos import Holdout, holdout_match, read_holdout, read_posts, source_post
from hole_model.splits import SplitError

PROJECT = Path(__file__).resolve().parents[2]
CHECKED = ("correct", "correction")
STRATA = ("no touching hole", "1 to 3 touching holes", "4 or more touching holes")
VERDICTS = ("ok", "wrong")
MAX_BODY = 64 * 1024
MAX_NOTE = 2000
PAGE = Path(__file__).with_name("review_marks.html")


class ReviewError(ValueError):
    """A request or file the review refuses."""


def touching(holes: list[dict[str, Any]]) -> int:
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


def stratum(row: dict[str, Any]) -> int:
    n = touching(row["holes"])
    return 0 if n == 0 else 1 if n <= 3 else 2


def draw_sample(rows: list[dict[str, Any]], size: int, seed: int) -> list[dict[str, Any]]:
    """`size` checked photos, an equal share from each touching-hole stratum, drawn with `seed`; a stratum short of
    photos leaves its rest to the others."""
    rng = random.Random(seed)
    pools: list[list[dict[str, Any]]] = [[], [], []]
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
    rows: list[dict[str, Any]], posts: dict[str, str], holdout: Holdout, photo_dhash: Callable[[dict[str, Any]], int]
) -> list[dict[str, Any]]:
    """The checked rows that match no holdout photo by the keys `convert` drops them by."""
    return [
        r for r in rows if r["verdict"] in CHECKED and not holdout_match(r, source_post(r, posts), holdout, photo_dhash)
    ]


def item(row: dict[str, Any]) -> dict[str, Any]:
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


class Review:
    """The sample, the photos it may serve and the verdict file."""

    def __init__(self, rows: list[dict[str, Any]], photos: Path, out: Path, size: int, seed: int) -> None:
        self.rows = draw_sample(rows, size, seed)
        self.items = [item(r) for r in self.rows]
        self.photos = photos
        self.out = out
        self.lock = threading.Lock()
        ids = [i["id"] for i in self.items]
        self.state: dict[str, Any] = {
            "sample": {
                "size": len(ids),
                "seed": seed,
                "drawn": "equal shares of the checked photos per touching-hole stratum, a short stratum filled from "
                + "the others: "
                + ", ".join(STRATA),
                "strata": {s: sum(stratum(r) == k for r in self.rows) for k, s in enumerate(STRATA)},
                "photos": ids,
                # the same photos with other marks must not inherit the verdicts
                "marks": hashlib.sha256(json.dumps(self.items, sort_keys=True).encode()).hexdigest(),
            },
            "verdicts": {},
        }
        if out.exists():
            saved = json.loads(out.read_text())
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
            data = json.loads(body)
        except json.JSONDecodeError as e:
            raise ReviewError("not JSON") from e
        if not isinstance(data, dict) or data.get("id") not in self.state["sample"]["photos"]:
            raise ReviewError("no photo of the sample")
        if data.get("verdict") not in VERDICTS:
            raise ReviewError("verdict is ok or wrong")
        note = data.get("note", "")
        if not isinstance(note, str) or len(note) > MAX_NOTE:
            raise ReviewError(f"note is text of at most {MAX_NOTE} characters")
        # the server answers each request in its own thread
        with self.lock:
            self.state["verdicts"][data["id"]] = {
                "verdict": data["verdict"],
                "note": note,
                "saved": datetime.now(UTC).isoformat(timespec="seconds"),
            }
            tmp = self.out.with_suffix(".tmp")
            tmp.write_text(json.dumps(self.state, indent=1) + "\n")
            os.replace(tmp, self.out)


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
            self.wfile.write(body)

        def do_GET(self) -> None:
            path = self.path.split("?")[0]
            if path == base:
                self.send(200, PAGE.read_bytes(), "text/html; charset=utf-8")
            elif path == base + "sample.json":
                self.send(200, json.dumps({**review.state, "items": review.items}).encode(), "application/json")
            elif path.startswith(base + "photo/") and path[len(base) + 6 :].isdigit():
                index = int(path[len(base) + 6 :])
                try:
                    self.send(200, *review.photo(index))
                except (IndexError, ReviewError, OSError):
                    self.send(404, b"", "text/plain")
            else:
                self.send(404, b"", "text/plain")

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

        def log_message(self, format: str, *args: Any) -> None:
            pass

    return Handler


def main(argv: list[str] | None = None) -> None:
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0] if __doc__ else None)
    p.add_argument("--photos", type=Path, required=True, help="corpus folder that the marks' image paths start from")
    p.add_argument("--marks", type=Path, required=True, help="local marks file, one JSON row per photo")
    p.add_argument("--holdout", type=Path, nargs="+", required=True, help="holdout folders: their photos are left out")
    p.add_argument("--out", type=Path, default=PROJECT / "runs" / "mark-review.json", help="verdict file")
    p.add_argument("--size", type=int, default=30, help="photos in the sample")
    p.add_argument("--seed", type=int, default=57)
    p.add_argument("--port", type=int, default=0, help="default: a free port")
    p.add_argument("--no-open", action="store_true", help="print the address without opening a browser")
    a = p.parse_args(argv)
    if not a.marks.is_file():
        sys.exit(f"{a.marks}: no marks file; pass the local marks file with --marks")
    rows = [json.loads(line) for line in a.marks.read_text().splitlines() if line.strip()]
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
        webbrowser.open(url)
    with contextlib.suppress(KeyboardInterrupt):
        server.serve_forever()


if __name__ == "__main__":
    main()
