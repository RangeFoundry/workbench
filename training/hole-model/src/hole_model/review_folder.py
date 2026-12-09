"""Builds a review folder of every checked photo.

It holds a JPEG with its checked marks drawn and numbered, and an index.html that opens by double-click and saves a
Fully correct, Improve or Unusable verdict with a note per photo.

usage: uv run python -m hole_model.review_folder --photos <corpus folder> --marks <marks file> --holdout <folder>...
    --out <folder>
"""

import argparse
import json
import re
import sys
from collections.abc import Sequence
from pathlib import Path
from typing import NotRequired, TypedDict, cast

from PIL import Image, ImageDraw, ImageFont, ImageOps

from hole_model.dhash import dhash
from hole_model.real_photos import (
    CONFIRMED,
    UNUSABLE,
    Holdout,
    MarkRow,
    holdout_match,
    marks_digest,
    read_holdout,
    read_marks,
    read_posts,
    source_post,
)
from hole_model.splits import SplitError

LONG_SIDE = 1600
QUALITY = 80
MARK = (0, 180, 216)
# a larger number in a post is a distance, a caliber or a barrel life, not a group size
MAX_STATED = 100
PAGE = Path(__file__).with_name("review_folder.html")
USUAL_COUNTS = (3, 5, 10, 20)
COUNT_WORDS = {
    "drei": 3,
    "vier": 4,
    "fünf": 5,
    "sechs": 6,
    "sieben": 7,
    "acht": 8,
    "neun": 9,
    "zehn": 10,
    "zwölf": 12,
    "fünfzehn": 15,
    "zwanzig": 20,
    "dreißig": 30,
    "three": 3,
    "five": 5,
    "ten": 10,
    "twenty": 20,
}
SHOT_WORDS = r"(?:schuss|schüsse|schuß|schuesse|treffer|shots?)\b"
STATED = re.compile(
    r"\b(\d{1,3}|" + "|".join(sorted(COUNT_WORDS, key=len, reverse=True)) + r")\s*-?\s*" + SHOT_WORDS,
    re.IGNORECASE,
)
README = """Hole mark verification

The photos are third-party forum photos and not ours to publish: do not post or share them.

1. Double-click index.html. It opens in the browser and needs no internet.
2. It shows one photo at a time. Check its numbered blue marks; click the photo to see it full size.
   Fully correct: every hole has exactly one mark, no mark sits on no hole, and a dashed box covers only a spot
   where single holes cannot be told apart.
   Improve: something is wrong or missing; say what in the note (mark numbers help).
   Unusable: the photo cannot teach the model, for example no holes can be seen.
   Keys: 1 or Right for Fully correct, 2 or Up for Improve, 3 or Left for Unusable, Z or Backspace to go back.
   On a phone, swipe right for Fully correct and left for Unusable.
3. Verdicts save in the browser as you go. Use the same browser to continue later.
   Start over keeps the current verdicts as a backup in the browser and starts with none.
4. When done, press Export and put the downloaded verdicts.json into this folder.
"""


def reviewable(rows: list[MarkRow], posts: dict[str, str], holdout: Holdout, photos: Path) -> list[MarkRow]:
    """The checked rows, unusable ones included, that match no holdout photo by the keys `convert` drops them by."""
    return [
        r
        for r in rows
        if r["verdict"] in (*CONFIRMED, UNUSABLE)
        and not holdout_match(r, source_post(r, posts), holdout, lambda row: dhash(photos / row["image"]))
    ]


def stated_counts(text: str) -> list[int]:
    """The distinct shot counts a post text states ("10 Schuss", "fünf Treffer", "5 shots"), in order."""
    counts: list[int] = []
    for word in cast("list[str]", STATED.findall(text)):
        n = int(word) if word.isdigit() else COUNT_WORDS[word.lower()]
        if 0 < n <= MAX_STATED and n not in counts:
            counts.append(n)
    return counts


def count_check(holes: int, stated: list[int]) -> bool:
    """Whether the post states a count and the mark count is none of them."""
    return bool(stated) and holes not in stated


def upright(path: Path, width: int, height: int) -> Image.Image:
    """The photo in the orientation whose size the marks' pixels refer to."""
    with Image.open(path) as raw:
        turned = ImageOps.exif_transpose(raw).convert("RGB")
        if turned.size == (width, height):
            return turned
        plain = raw.convert("RGB")
    if plain.size != (width, height):
        raise SplitError(f"{path}: {plain.size} px, but the marks are for {width} x {height}")
    return plain


def draw(photo: Image.Image, row: MarkRow) -> Image.Image:
    """The photo at `LONG_SIDE` px with each mark circled and numbered from 1, and each masked box dashed."""
    s = LONG_SIDE / max(photo.size)
    img = photo.resize((round(photo.width * s), round(photo.height * s)), Image.Resampling.LANCZOS)
    d = ImageDraw.Draw(img)
    font = ImageFont.load_default(20)
    for x, y, w, h in (r["box_px"] for r in row["masked_regions"]):
        corners = [(x * s, y * s), ((x + w) * s, y * s), ((x + w) * s, (y + h) * s), (x * s, (y + h) * s)]
        for (ax, ay), (bx, by) in zip(corners, corners[1:] + corners[:1], strict=True):
            for t in (i / 20 for i in range(20)):
                u = t + 1 / 40
                d.line([(ax + (bx - ax) * t, ay + (by - ay) * t), (ax + (bx - ax) * u, ay + (by - ay) * u)], MARK, 3)
    for n, hole in enumerate(row["holes"], 1):
        cx, cy, r = hole["x_px"] * s, hole["y_px"] * s, max(hole["diameter_px"] * s / 2, 4)
        d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=MARK, width=2)
        d.ellipse([cx - 2, cy - 2, cx + 2, cy + 2], fill=MARK)
        d.text((cx + r * 0.7, cy - r * 0.7), str(n), (255, 255, 255), font, "lb", stroke_width=3, stroke_fill=(0, 0, 0))
    return img


def item(n: int, row: MarkRow, post_text: str) -> dict[str, object]:
    """What the page shows of one photo; the shot-count hint is advisory, as a post may describe several groups."""
    stated = stated_counts(post_text)
    return {
        "n": n,
        "id": row["id"],
        "marks": marks_digest(row),
        "split": row["split"],
        "holes": len(row["holes"]),
        "boxes": len(row["masked_regions"]),
        "unusable": row["verdict"] == UNUSABLE,
        "note": row.get("note", ""),
        "postText": post_text,
        "stated": stated,
        "countCheck": count_check(len(row["holes"]), stated),
        "usualCount": len(row["holes"]) in USUAL_COUNTS,
    }


def build(rows: list[MarkRow], photos: Path, out: Path, post_texts: dict[str, str]) -> int:
    """Writes the JPEGs, index.html and README.txt into `out`, count-check photos first; returns the photo count.

    `post_texts` maps the original sha256 of a photo to the text of its forum post.
    """
    (out / "photos").mkdir(parents=True, exist_ok=True)
    # a photo left out since the last build, a new holdout match for one, must not stay in the folder
    for old in (out / "photos").glob("*.jpg"):
        if old.stem not in {r["id"] for r in rows}:
            old.unlink()
    texts = {r["id"]: post_texts.get(r["original_sha256"], "") for r in rows}
    stated = {r["id"]: stated_counts(texts[r["id"]]) for r in rows}
    hints = {r["id"]: count_check(len(r["holes"]), stated[r["id"]]) for r in rows}
    items: list[dict[str, object]] = []
    for n, row in enumerate(sorted(rows, key=lambda r: (not hints[r["id"]], r["id"])), 1):
        img = draw(upright(photos / row["image"], row["width"], row["height"]), row)
        img.save(out / "photos" / f"{row['id']}.jpg", quality=QUALITY, optimize=True)
        items.append(item(n, row, texts[row["id"]]))
        print(f"{n}/{len(rows)} {row['id']}", end="\r", file=sys.stderr)
    with_count = sum(map(bool, stated.values()))
    print(f"{sum(hints.values())} photos flagged for a count check, {with_count} with a stated count")
    data = json.dumps(items, ensure_ascii=False).replace("</", "<\\/")
    page = PAGE.read_text(encoding="utf-8").replace("/*ITEMS*/[]", data)
    _ = (out / "index.html").write_text(page, encoding="utf-8")
    _ = (out / "README.txt").write_text(README, encoding="utf-8")
    return len(items)


class PostText(TypedDict):
    sha256: str
    post_text: NotRequired[str | None]


class Args(argparse.Namespace):
    """The parsed arguments; argparse sets each one."""

    photos: Path = Path()
    marks: Path = Path()
    holdout: Sequence[Path] = ()
    out: Path = Path()
    post_texts: Path | None = None


def main(argv: list[str] | None = None) -> None:
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0] if __doc__ else None)
    _ = p.add_argument(
        "--photos", type=Path, required=True, help="corpus folder that the marks' image paths start from"
    )
    _ = p.add_argument("--marks", type=Path, required=True, help="local marks file, one JSON row per photo")
    _ = p.add_argument(
        "--holdout", type=Path, nargs="+", required=True, help="holdout folders: their photos are left out"
    )
    _ = p.add_argument("--out", type=Path, required=True, help="review folder; keep it outside the repository")
    _ = p.add_argument(
        "--post-texts", type=Path, help="local manifest.json with the sha256 and post_text of each photo"
    )
    a = p.parse_args(argv, Args())
    if not a.marks.is_file():
        sys.exit(f"{a.marks}: no marks file; pass the local marks file with --marks")
    rows = read_marks(a.marks)
    try:
        rows = reviewable(rows, read_posts(a.photos / "images.jsonl"), read_holdout(a.holdout), a.photos)
        text = a.post_texts.read_text(encoding="utf-8") if a.post_texts else "[]"
        manifest = cast("list[PostText]", json.loads(text))
        count = build(rows, a.photos, a.out, {m["sha256"]: m.get("post_text") or "" for m in manifest})
    except SplitError as e:
        sys.exit(str(e))
    print(f"{count} photos in {a.out}")


if __name__ == "__main__":
    main()
