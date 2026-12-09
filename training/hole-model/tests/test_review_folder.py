from pathlib import Path

import pytest
from PIL import Image

from hole_model.apply_verdicts import VerdictError, apply
from hole_model.real_photos import Holdout, MarkRow, marks_digest
from hole_model.review_folder import build, count_check, reviewable, stated_counts


def row(name: str, verdict: str = "correction") -> MarkRow:
    return {
        "id": name,
        "image": f"images/{name}.jpg",
        "image_sha256": name[-1] * 64,
        "original_sha256": name[0] * 64,
        "width": 40,
        "height": 30,
        "split": "train",
        "verdict": verdict,
        "positions_status": "complete_visible",
        "holes": [{"x_px": 10.0, "y_px": 10.0, "diameter_px": 6, "source": "confirmed"}],
        "masked_regions": [{"box_px": [20.0, 5.0, 10.0, 10.0]}],
    }


def test_the_folder_holds_checked_and_unusable_photos_but_no_holdout_match(tmp_path: Path) -> None:
    (tmp_path / "images").mkdir()
    for name in ("a1", "b2", "c3", "d4"):
        Image.new("RGB", (40, 30), "white").save(tmp_path / "images" / f"{name}.jpg")
    rows = [row("a1"), row("b2", "unusable"), row("c3"), row("d4", "unchecked")]
    holdout = Holdout(frozenset({"3" * 64}), frozenset(), frozenset())
    kept = reviewable(rows, {"1" * 64: "p", "2" * 64: "q", "3" * 64: "r", "4" * 64: "s"}, holdout, tmp_path)
    (tmp_path / "out" / "photos").mkdir(parents=True)
    _ = (tmp_path / "out" / "photos" / "c3.jpg").write_bytes(b"from an earlier build")
    assert build(kept, tmp_path, tmp_path / "out", {}) == 2
    assert sorted(p.name for p in (tmp_path / "out" / "photos").iterdir()) == ["a1.jpg", "b2.jpg"]
    assert '"id": "b2"' in (tmp_path / "out" / "index.html").read_text()


def test_verdicts_set_the_owner_fields_and_skip_photos_whose_marks_changed() -> None:
    rows = [row("a1"), row("b2"), row("c3")]
    verdicts = {
        "a1": {"marks": marks_digest(rows[0]), "verdict": "correct", "note": ""},
        "b2": {"marks": marks_digest(rows[1]), "verdict": "improve", "note": "mark 1 is off"},
        "c3": {"marks": "0" * 16, "verdict": "unusable", "note": ""},
    }
    applied, stale = apply(rows, {"verdicts": verdicts})
    assert applied == {"correct": 1, "improve": 1}
    assert stale == ["c3"]
    assert [(r.get("owner_verdict"), r.get("owner_note"), r.get("owner_marks")) for r in rows] == [
        ("correct", "", marks_digest(rows[0])),
        ("improve", "mark 1 is off", marks_digest(rows[1])),
        (None, None, None),
    ]


@pytest.mark.parametrize(
    "verdicts",
    [{"x9": {"marks": "", "verdict": "correct", "note": ""}}, {"a1": {"marks": "", "verdict": "ok", "note": ""}}],
)
def test_verdicts_of_unknown_photos_or_kinds_are_refused(verdicts: dict[str, dict[str, str]]) -> None:
    with pytest.raises(VerdictError):
        _ = apply([row("a1")], {"verdicts": verdicts})


def test_post_texts_state_shot_counts_in_digits_and_number_words() -> None:
    assert stated_counts("10 Schuss liegend, dann fünf Treffer und 5 shots; 1000 Schuss Laufleben") == [10, 5]
    assert stated_counts("Gruppe auf 100 m") == []


def test_a_count_check_flags_marks_off_the_stated_count_or_off_the_usual_group_sizes() -> None:
    assert [count_check(9, [10]), count_check(10, [10]), count_check(5, [10, 5])] == [True, False, False]
    assert [count_check(7, []), count_check(20, [])] == [True, False]
