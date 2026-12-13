"""Converts the merged hole marks of real photos into train and validation label sets, without holdout matches."""

import hashlib
import json
import re
import statistics
from collections import Counter
from collections.abc import Callable, Iterable, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import NotRequired, TypedDict, cast

from hole_model.dhash import MAX_DISTANCE, ManifestRow, dhash, distance
from hole_model.splits import REAL_CONFIRMED, REAL_OWNER_CONFIRMED, REAL_UNCHECKED, SplitError

CONFIRMED = ("correct", "correction")
UNCHECKED = ("unchecked", "fix_later")
UNUSABLE = "unusable"
# model marks that are complete outside their masked regions; the other statuses train only when confirmed
TRAINABLE_STATUS = ("complete_visible", "partial")
DHASH = re.compile(r"^[0-9a-f]{16}$")


class Hole(TypedDict):
    x_px: float
    y_px: float
    diameter_px: float
    source: str


class Region(TypedDict):
    box_px: list[float]


class Changes(TypedDict, total=False):
    old_holes: list[object]
    old_regions: list[object]
    added: int
    removed: list[object]
    moved: list[object]


class MarkRow(TypedDict):
    """One row of the merged marks file; a key the code reads but the row lacks fails there, as before."""

    id: str
    image: str
    image_sha256: str
    original_sha256: str
    width: int
    height: int
    split: str
    verdict: str
    positions_status: str
    holes: list[Hole]
    masked_regions: list[Region]
    note: NotRequired[str]
    target_type: NotRequired[str]
    changes: NotRequired[Changes]
    owner_verdict: NotRequired[str]
    owner_note: NotRequired[str]
    owner_marks: NotRequired[str]


class CorpusImage(TypedDict):
    sha256: str
    original_sha256: str
    source_group: str


class ImageRow(TypedDict):
    """One row of a corpus or holdout images.jsonl."""

    image: CorpusImage


class LabelHole(TypedDict):
    x: float
    y: float
    uncertain: bool


class LabelEntry(TypedDict):
    sha256: str
    session: str
    usable: bool
    complete: bool
    size: list[int]
    visibleDiameterPx: float
    holes: list[LabelHole]
    masked: list[list[float]]
    data: str


@dataclass(frozen=True)
class Holdout:
    """The sha256 values, source posts and dHash values of the holdout photos; nothing else of them is read."""

    hashes: frozenset[str]
    posts: frozenset[str]
    dhashes: frozenset[int]

    def near(self, photo_dhash: int) -> bool:
        """Whether a photo of this dHash is within `MAX_DISTANCE` bits of a holdout photo."""
        return any(distance(photo_dhash, d) <= MAX_DISTANCE for d in self.dhashes)


def _rows(path: Path) -> list[object]:
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]


def read_marks(path: Path) -> list[MarkRow]:
    """The rows of a merged marks file, one JSON object per line."""
    return cast("list[MarkRow]", _rows(path))


def marks_digest(row: MarkRow) -> str:
    """Changes when the photo or its marks change, so a verdict never confirms marks the owner did not see."""
    marks = [row["image_sha256"], row["holes"], row["masked_regions"]]
    return hashlib.sha256(json.dumps(marks, sort_keys=True).encode()).hexdigest()[:16]


def read_holdout(folders: Iterable[Path]) -> Holdout:
    """The holdout keys of `folders`.

    They are `sha256`, `source_group` and `dhash` of manifest.json rows and `sha256`, `original_sha256` and
    `source_group` of images.jsonl rows.
    """
    hashes: set[str] = set()
    posts: set[str] = set()
    dhashes: set[int] = set()
    for folder in folders:
        for row in cast("list[ManifestRow]", json.loads((folder / "manifest.json").read_text())):
            digest = row.get("dhash", "")
            if not DHASH.match(digest):
                raise SplitError(
                    f"{folder}: a manifest row without a dhash; run hole-model holdout-dhash on the folder"
                )
            hashes.add(row["sha256"])
            posts.add(row["source_group"])
            dhashes.add(int(digest, 16))
        for line in cast("list[ImageRow]", _rows(folder / "images.jsonl")):
            image = line["image"]
            # a holdout row may lack either hash
            hashes.update(h for k in ("sha256", "original_sha256") if (h := image.get(k)) is not None)
            posts.add(image["source_group"])
    return Holdout(frozenset(hashes), frozenset(posts), frozenset(dhashes))


def read_posts(path: Path) -> dict[str, str]:
    """The source post of each photo of a corpus `images.jsonl`, by its image sha256 and its original sha256."""
    posts: dict[str, str] = {}
    for row in cast("list[ImageRow]", _rows(path)):
        image = row["image"]
        posts[image["sha256"]] = posts[image["original_sha256"]] = image["source_group"]
    return posts


def source_post(row: MarkRow, posts: dict[str, str]) -> str:
    post = posts.get(row["image_sha256"]) or posts.get(row["original_sha256"])
    if post is None:
        raise SplitError(f"{row['image']}: no source post")
    return post


def holdout_match(row: MarkRow, post: str, holdout: Holdout, photo_dhash: Callable[[MarkRow], int]) -> str | None:
    """Why a merged row matches a holdout photo, or None; its photo is read only when no hash or post matches."""
    if row["image_sha256"] in holdout.hashes or row["original_sha256"] in holdout.hashes:
        return "holdout sha256"
    if post in holdout.posts:
        return "holdout post"
    if holdout.near(photo_dhash(row)):
        return "holdout dhash"
    return None


def in_validation(post: str, share: float) -> bool:
    """A fixed share of the source posts, chosen by the hash of the post so a rerun splits the same way."""
    return int(hashlib.sha256(post.encode()).hexdigest()[:8], 16) < share * 2**32


def cut(box: list[float], square: tuple[float, float, float, float]) -> list[list[float]]:
    """The parts of an x, y, width, height box outside a left, top, right, bottom square, as up to four boxes."""
    x, y, w, h = box
    left, top, right, bottom = square
    if left >= x + w or right <= x or top >= y + h or bottom <= y:
        return [box]
    y0, y1 = max(y, top), min(y + h, bottom)
    parts = [[x, y, w, top - y], [x, bottom, w, y + h - bottom], [x, y0, left - x, y1 - y0]]
    parts.append([right, y0, x + w - right, y1 - y0])
    return [p for p in parts if p[2] > 0 and p[3] > 0]


def entry(row: MarkRow, post: str, data: str) -> LabelEntry:
    """The label set entry of a merged row: holes in px, its masked regions as px boxes, the median hole diameter.

    On a confirmed photo the boxes leave out the square of each mark, so a checked hole of a touching cluster
    trains and scores as a hole.
    """
    diameter = statistics.median(h["diameter_px"] for h in row["holes"] if h.get("diameter_px"))
    masked = [r["box_px"] for r in row["masked_regions"]]
    if data in (REAL_CONFIRMED, REAL_OWNER_CONFIRMED):
        for h in row["holes"]:
            r = (h.get("diameter_px") or diameter) / 2
            square = (h["x_px"] - r, h["y_px"] - r, h["x_px"] + r, h["y_px"] + r)
            masked = [part for box in masked for part in cut(box, square)]
    return {
        "sha256": row["image_sha256"],
        "session": post,
        "usable": True,
        # every hole outside the masked boxes is marked
        "complete": True,
        "size": [row["width"], row["height"]],
        "visibleDiameterPx": diameter,
        "holes": [{"x": h["x_px"], "y": h["y_px"], "uncertain": False} for h in row["holes"]],
        "masked": masked,
        "data": data,
    }


def convert(
    rows: Iterable[MarkRow],
    posts: dict[str, str],
    holdout: Holdout,
    validation_share: float,
    photo_dhash: Callable[[MarkRow], int],
) -> tuple[dict[str, dict[str, LabelEntry]], Counter[str]]:
    """The train and validation label sets, keyed by image path, and the dropped photos per reason.

    `photo_dhash` gives the dHash of a row's photo.
    """
    sets: dict[str, dict[str, LabelEntry]] = {"train": {}, "validation": {}}
    dropped: Counter[str] = Counter()
    for row in rows:
        verdict = row["verdict"]
        # owner approval holds only for the marks it was given on
        owner_confirmed = row.get("owner_verdict") == "correct" and row.get("owner_marks") == marks_digest(row)
        if verdict not in (*CONFIRMED, *UNCHECKED, UNUSABLE):
            raise SplitError(f"{row['image']}: unknown verdict {verdict!r}")
        post = source_post(row, posts)
        if reason := holdout_match(row, post, holdout, photo_dhash):
            dropped[reason] += 1
        elif row.get("owner_verdict") == UNUSABLE:
            dropped["owner unusable"] += 1
        elif verdict == UNUSABLE and not owner_confirmed:
            dropped["unusable"] += 1
        elif verdict in UNCHECKED and row["positions_status"] not in TRAINABLE_STATUS:
            dropped["unchecked and neither complete nor partial"] += 1
        elif not any(h.get("diameter_px") for h in row["holes"]):
            dropped["no hole size"] += 1
        else:
            if owner_confirmed:
                data = REAL_OWNER_CONFIRMED
            else:
                data = REAL_CONFIRMED if verdict in CONFIRMED else REAL_UNCHECKED
            split = "validation" if in_validation(post, validation_share) else "train"
            sets[split][row["image"]] = entry(row, post, data)
    return sets, dropped


def write(
    labels: Path, posts: Path, holdout: Sequence[Path], out: Path, validation_share: float
) -> dict[str, dict[str, int]]:
    """Writes train.json and validation.json into `out`; returns the photos per split and data class and the drops."""
    if not 0 < validation_share < 1:
        raise SplitError("--validation-share is a fraction between 0 and 1, both excluded")
    if not labels.is_file():
        raise SplitError(f"{labels}: no marks file; pass the local marks file with --labels")
    # a relative image path starts from the corpus folder, where images.jsonl lies
    rows: list[MarkRow] = [{**r, "image": str(posts.parent / r["image"])} for r in read_marks(labels)]
    sets, dropped = convert(
        rows, read_posts(posts), read_holdout(holdout), validation_share, lambda row: dhash(Path(row["image"]))
    )
    out.mkdir(parents=True, exist_ok=True)
    counts: dict[str, dict[str, int]] = {"dropped": dict(sorted(dropped.items()))}
    for split, photos in sets.items():
        _ = (out / f"{split}.json").write_text(json.dumps({"photos": photos}, indent=1) + "\n")
        counts[split] = dict(sorted(Counter(p["data"] for p in photos.values()).items()))
    return counts
