"""Collects open, checked training-photo GitHub issues into a local review folder (#153).

Only photos the owner later rates Fully correct, or Improve once fixed, enter training via #149's apply_verdicts.
The sealed holdout never accepts submissions, and one contributor is capped to a small share of collected photos.

usage: uv run python -m hole_model.collect_submissions --issues <issues.json> --holdout <folder>...
    --out <review-folder> [--photos-dir <local-photos>] [--max-contributor-share 0.15]
"""

import argparse
import json
import math
from collections import Counter
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import TypedDict, cast

from hole_model.dhash import MAX_DISTANCE, distance
from hole_model.real_photos import UNUSABLE, Holdout, Hole, MarkRow, read_holdout
from hole_model.review_folder import build as build_review_folder
from hole_model.training_submission import (
    CHECK_MARKER_RE,
    SubmissionError,
    download_image,
    is_trusted_comment,
    parse_submission_body,
    validate_image_bytes,
)

DEFAULT_MAX_CONTRIBUTOR_SHARE = 0.15


class IssueAuthor(TypedDict):
    login: str


class IssueComment(TypedDict):
    body: str
    author: IssueAuthor


class SubmissionIssue(TypedDict):
    """One open GitHub issue exported from `gh issue list --label 'training photo' --state open --json ...`."""

    number: int
    title: str
    body: str
    author: IssueAuthor
    comments: list[IssueComment]


def is_checked(issue: SubmissionIssue) -> bool:
    """True when the automated training-photo workflow left a passing check marker on `issue`."""
    for comment in issue.get("comments", []):
        if not is_trusted_comment(cast("dict[str, object]", cast("object", comment))):
            continue
        for match in CHECK_MARKER_RE.finditer(comment.get("body", "")):
            try:
                meta = cast("dict[str, object]", json.loads(match.group(1)))
            except json.JSONDecodeError:
                continue
            if meta.get("ok") is True:
                return True
    return False


def matches_holdout(sha256: str, dhash_int: int, holdout: Holdout) -> bool:
    """True when a submission matches any sealed holdout photo by SHA-256 or dHash."""
    if sha256 in holdout.hashes:
        return True
    return any(distance(dhash_int, h) <= MAX_DISTANCE for h in holdout.dhashes)


def cap_by_contributor[T](
    items: Sequence[tuple[str, T]],
    *,
    max_share: float = DEFAULT_MAX_CONTRIBUTOR_SHARE,
    existing_total: int = 0,
) -> list[T]:
    """Limits each contributor so retained items satisfy `count <= floor((existing + retained) * max_share)`."""
    if not items or max_share <= 0:
        return []
    author_totals = Counter(contributor.lower() for contributor, _ in items)
    cap = max(author_totals.values())
    while cap > 0:
        retained = sum(min(n, cap) for n in author_totals.values())
        if cap <= math.floor((existing_total + retained) * max_share):
            break
        cap -= 1
    if cap == 0:
        return []
    counts: Counter[str] = Counter()
    kept: list[T] = []
    for contributor, value in items:
        key = contributor.lower()
        if counts[key] >= cap:
            continue
        counts[key] += 1
        kept.append(value)
    return kept


@dataclass(frozen=True)
class CollectOptions:
    """Parameters controlling holdout exclusion, download, and contributor cap."""

    holdout: Holdout
    out: Path
    fetch: Callable[[str], bytes] = download_image
    max_contributor_share: float = DEFAULT_MAX_CONTRIBUTOR_SHARE
    existing_training_count: int = 0


def collect(issues: Sequence[SubmissionIssue], options: CollectOptions) -> list[MarkRow]:
    """Downloads checked issues, excludes holdout/duplicates, caps contributor share, and builds a review folder."""
    corpus_dir = options.out / "corpus"
    corpus_dir.mkdir(parents=True, exist_ok=True)
    seen_shas: set[str] = set()
    seen_dhashes: set[int] = set()
    candidates: list[tuple[str, MarkRow]] = []
    notes: dict[str, str] = {}

    for issue in sorted(issues, key=lambda i: i["number"]):
        if not is_checked(issue):
            continue
        try:
            parsed = parse_submission_body(issue["body"])
            raw = options.fetch(parsed.image_url)
            expected = parsed.payload["image"]
            checked = validate_image_bytes(raw, expected_size=(expected["width"], expected["height"]))
        except SubmissionError:
            continue
        if matches_holdout(checked.sha256, checked.dhash_int, options.holdout):
            continue
        if checked.sha256 in seen_shas or any(distance(checked.dhash_int, h) <= MAX_DISTANCE for h in seen_dhashes):
            continue
        seen_shas.add(checked.sha256)
        seen_dhashes.add(checked.dhash_int)

        row_id = f"gh-{issue['number']}"
        rel_image = f"{row_id}.jpg"
        _ = (corpus_dir / rel_image).write_bytes(raw)
        holes: list[Hole] = [
            {
                "x_px": float(s["x_px"]),
                "y_px": float(s["y_px"]),
                "diameter_px": float(d) if (d := s.get("diameter_px")) is not None and float(d) > 0 else 0.0,
                "source": "user_submission",
            }
            for s in parsed.payload.get("shots", [])
        ]
        author = issue.get("author", {}).get("login") or "unknown"
        row: MarkRow = {
            "id": row_id,
            "image": rel_image,
            "image_sha256": checked.sha256,
            "original_sha256": checked.sha256,
            "width": checked.width,
            "height": checked.height,
            "split": "train",
            "verdict": UNUSABLE if parsed.unusable else "unchecked",
            "positions_status": "needs_review",
            "holes": holes,
            "masked_regions": [],
            "note": f"GitHub #{issue['number']} by @{author}",
        }
        if "target" in parsed.payload:
            row["target_type"] = parsed.payload["target"]
        candidates.append((author, row))
        notes[checked.sha256] = issue.get("title", "")

    selected = cap_by_contributor(
        candidates,
        max_share=options.max_contributor_share,
        existing_total=options.existing_training_count,
    )
    marks_path = options.out / "submissions.jsonl"
    _ = marks_path.write_text(
        "\n".join(json.dumps(r, ensure_ascii=False) for r in selected) + ("\n" if selected else ""),
        encoding="utf-8",
    )
    _ = build_review_folder(selected, corpus_dir, options.out / "review", notes)
    return selected


class CollectArgs(argparse.Namespace):
    """CLI arguments for `collect_submissions`."""

    issues: Path = Path()
    holdout: Sequence[Path] = ()
    out: Path = Path()
    max_contributor_share: float = DEFAULT_MAX_CONTRIBUTOR_SHARE
    existing_training_count: int = 0


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Collect checked training-photo GitHub issues into a review folder.")
    _ = parser.add_argument(
        "--issues", type=Path, required=True, help="JSON from gh issue list --label 'training photo'"
    )
    _ = parser.add_argument("--holdout", type=Path, nargs="+", required=True, help="Sealed holdout folders to exclude")
    _ = parser.add_argument("--out", type=Path, required=True, help="Output folder (keep outside the repository)")
    _ = parser.add_argument("--max-contributor-share", type=float, default=DEFAULT_MAX_CONTRIBUTOR_SHARE)
    _ = parser.add_argument("--existing-training-count", type=int, default=0)
    args = parser.parse_args(argv, CollectArgs())
    raw_issues = cast("list[SubmissionIssue]", json.loads(args.issues.read_text(encoding="utf-8")))
    holdout = read_holdout(args.holdout)
    selected = collect(
        raw_issues,
        CollectOptions(
            holdout=holdout,
            out=args.out,
            max_contributor_share=args.max_contributor_share,
            existing_training_count=args.existing_training_count,
        ),
    )
    print(f"Collected {len(selected)} submissions into {args.out / 'review'}")


if __name__ == "__main__":
    main()
