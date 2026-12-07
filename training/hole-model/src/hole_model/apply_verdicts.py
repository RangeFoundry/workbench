"""Reads the owner's verdicts.json of a review folder into the local marks file: each judged row gets `owner_verdict`
(correct, improve or unusable), `owner_note` and `owner_marks`, the digest of the marks the verdict was given on.

usage: uv run python -m hole_model.apply_verdicts --verdicts <review folder>/verdicts.json --marks <marks file>
"""

import argparse
import json
import os
import sys
from collections import Counter
from pathlib import Path
from typing import Any

from hole_model.real_photos import marks_digest

OWNER_VERDICTS = ("correct", "improve", "unusable")


class VerdictError(ValueError):
    """A verdict file the import refuses."""


def apply(rows: list[dict[str, Any]], verdicts: Any) -> tuple[Counter[str], list[str]]:
    """Sets the owner fields on `rows` in place; returns the applied verdicts per kind and the ids skipped because
    their marks changed since the review folder was built."""
    if not isinstance(verdicts, dict) or not isinstance(verdicts.get("verdicts"), dict):
        raise VerdictError("not a verdict file: it maps verdicts to photo ids")
    by_id = {r["id"]: r for r in rows}
    applied: Counter[str] = Counter()
    stale = []
    for photo, v in verdicts["verdicts"].items():
        if photo not in by_id:
            raise VerdictError(f"photo {photo} is not in the marks file")
        if not isinstance(v, dict) or v.get("verdict") not in OWNER_VERDICTS or not isinstance(v.get("note"), str):
            raise VerdictError(f"photo {photo}: a verdict is one of {', '.join(OWNER_VERDICTS)} with a note")
        if v.get("marks") != marks_digest(by_id[photo]):
            stale.append(photo)
            continue
        by_id[photo]["owner_verdict"] = v["verdict"]
        by_id[photo]["owner_note"] = v["note"]
        by_id[photo]["owner_marks"] = v["marks"]
        applied[v["verdict"]] += 1
    return applied, stale


def main(argv: list[str] | None = None) -> None:
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0] if __doc__ else None)
    p.add_argument("--verdicts", type=Path, required=True, help="verdicts.json exported by the review folder")
    p.add_argument("--marks", type=Path, required=True, help="local marks file, one JSON row per photo; updated")
    a = p.parse_args(argv)
    rows = [json.loads(line) for line in a.marks.read_text(encoding="utf-8").splitlines() if line.strip()]
    try:
        applied, stale = apply(rows, json.loads(a.verdicts.read_text(encoding="utf-8")))
    except (VerdictError, json.JSONDecodeError) as e:
        sys.exit(f"{a.verdicts}: {e}")
    tmp = a.marks.with_suffix(".tmp")
    tmp.write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in rows), encoding="utf-8")
    os.replace(tmp, a.marks)
    print(f"applied {dict(sorted(applied.items()))} to {a.marks}")
    for photo in stale:
        print(f"skipped {photo}: its marks changed since the review folder was built")
    for r in rows:
        if r.get("owner_verdict") == "improve":
            print(f"re-check {r['id']}: {r['owner_note']}")


if __name__ == "__main__":
    main()
