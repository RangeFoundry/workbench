"""Reads the owner's verdicts.json of a review folder into the local marks file.

Each judged row gets `owner_verdict` (correct, improve or unusable), `owner_note` and `owner_marks`, the digest of the
marks the verdict was given on.

usage: uv run python -m hole_model.apply_verdicts --verdicts <review folder>/verdicts.json --marks <marks file>
"""

import argparse
import json
import sys
from collections import Counter
from pathlib import Path
from typing import cast

from hole_model.real_photos import MarkRow, marks_digest, read_marks
from hole_model.splits import json_object

OWNER_VERDICTS = ("correct", "improve", "unusable")


class VerdictError(ValueError):
    """A verdict file the import refuses."""


def apply(rows: list[MarkRow], verdicts: object) -> tuple[Counter[str], list[str]]:
    """Sets the owner fields on `rows` in place.

    Returns the applied verdicts per kind and the ids skipped because their marks changed since the review folder was
    built.
    """
    file = json_object(verdicts)
    by_photo = json_object(file.get("verdicts")) if file else None
    if by_photo is None:
        raise VerdictError("not a verdict file: it maps verdicts to photo ids")
    by_id = {r["id"]: r for r in rows}
    applied: Counter[str] = Counter()
    stale: list[str] = []
    for photo, value in by_photo.items():
        if photo not in by_id:
            raise VerdictError(f"photo {photo} is not in the marks file")
        v = json_object(value)
        verdict, note = (v.get("verdict"), v.get("note")) if v else (None, None)
        if v is None or not isinstance(verdict, str) or verdict not in OWNER_VERDICTS or not isinstance(note, str):
            raise VerdictError(f"photo {photo}: a verdict is one of {', '.join(OWNER_VERDICTS)} with a note")
        marks = v.get("marks")
        if not isinstance(marks, str) or marks != marks_digest(by_id[photo]):
            stale.append(photo)
            continue
        by_id[photo]["owner_verdict"] = verdict
        by_id[photo]["owner_note"] = note
        by_id[photo]["owner_marks"] = marks
        applied[verdict] += 1
    return applied, stale


class Args(argparse.Namespace):
    """The parsed arguments; argparse sets each one."""

    verdicts: Path = Path()
    marks: Path = Path()


def main(argv: list[str] | None = None) -> None:
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0] if __doc__ else None)
    _ = p.add_argument("--verdicts", type=Path, required=True, help="verdicts.json exported by the review folder")
    _ = p.add_argument("--marks", type=Path, required=True, help="local marks file, one JSON row per photo; updated")
    a = p.parse_args(argv, Args())
    rows = read_marks(a.marks)
    try:
        applied, stale = apply(rows, cast("object", json.loads(a.verdicts.read_text(encoding="utf-8"))))
    except (VerdictError, json.JSONDecodeError) as e:
        sys.exit(f"{a.verdicts}: {e}")
    tmp = a.marks.with_suffix(".tmp")
    _ = tmp.write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in rows), encoding="utf-8")
    _ = tmp.replace(a.marks)
    print(f"applied {dict(sorted(applied.items()))} to {a.marks}")
    for photo in stale:
        print(f"skipped {photo}: its marks changed since the review folder was built")
    for r in rows:
        if r.get("owner_verdict") == "improve":
            print(f"re-check {r['id']}: {r.get('owner_note', '')}")


if __name__ == "__main__":
    main()
