import json
from pathlib import Path
from typing import cast

import pytest

from hole_model.real_photos import Holdout, Hole, MarkRow
from hole_model.review_marks import Review, ReviewError, State, draw_sample, outside_holdout, touching


def hole(x: float, y: float, d: float = 10) -> Hole:
    return {"x_px": x, "y_px": y, "diameter_px": d, "source": "confirmed"}


def photo(n: int, touching_holes: int, verdict: str = "correction") -> MarkRow:
    """A checked photo with `touching_holes` holes in one touching row and one isolated hole."""
    holes = [hole(100 + 8 * i, 100) for i in range(touching_holes)] + [hole(300, 300)]
    return {
        "id": f"{n:04d}",
        "image": f"images/{n:04d}.jpg",
        "image_sha256": f"{n:x}".ljust(64, "0"),
        "original_sha256": "e" * 64,
        "width": 400,
        "height": 400,
        "split": "train",
        "verdict": verdict,
        "positions_status": "complete_visible",
        "holes": holes,
        "masked_regions": [],
    }


def test_holes_closer_than_their_mean_diameter_count_as_touching() -> None:
    assert touching([hole(0, 0), hole(9, 0), hole(30, 0)]) == 2
    assert touching([hole(0, 0, 10), hole(14, 0, 20)]) == 2
    assert touching([hole(0, 0), hole(10, 0)]) == 0


def test_the_sample_takes_equal_shares_per_stratum_and_fills_a_short_stratum_from_the_others() -> None:
    rows = (
        [photo(i, 0) for i in range(10)]
        + [photo(100 + i, 2) for i in range(10)]
        + [photo(200 + i, 5) for i in range(2)]
    )
    rows.append(photo(300, 5, verdict="unusable"))
    sample = draw_sample(rows, 9, seed=1)
    strata = [touching(r["holes"]) for r in sample]
    assert len(sample) == 9
    assert strata.count(5) == 2
    assert all(r["verdict"] != "unusable" for r in sample)
    assert [r["image"] for r in draw_sample(rows, 9, seed=1)] == [r["image"] for r in sample]


def test_a_photo_path_leaving_the_photo_folder_is_refused(tmp_path: Path) -> None:
    (tmp_path / "corpus" / "images").mkdir(parents=True)
    _ = (tmp_path / "corpus" / "images" / "0001.jpg").write_bytes(b"jpeg")
    _ = (tmp_path / "secret.jpg").write_bytes(b"secret")
    inside, outside = photo(1, 0), photo(2, 0)
    outside["image"] = "../secret.jpg"
    review = Review([inside, outside], tmp_path / "corpus", tmp_path / "review.json", 2, seed=1)
    assert review.photo(review.rows.index(inside)) == (b"jpeg", "image/jpeg")
    with pytest.raises(ReviewError, match="outside the photo folder"):
        _ = review.photo(review.rows.index(outside))


def test_a_verdict_is_saved_for_a_photo_of_the_sample_and_refused_otherwise(tmp_path: Path) -> None:
    out = tmp_path / "review.json"
    review = Review([photo(i, i % 3) for i in range(6)], tmp_path, out, 3, seed=1)
    first = str(review.items[0]["id"])
    review.save(json.dumps({"id": first, "verdict": "wrong", "note": "hole at 2 o'clock unmarked"}).encode())
    saved = cast("State", json.loads(out.read_text()))
    assert saved["verdicts"][first]["verdict"] == "wrong"
    assert saved["sample"]["photos"] == [i["id"] for i in review.items]
    with pytest.raises(ReviewError):
        review.save(json.dumps({"id": "f" * 12, "verdict": "ok"}).encode())
    with pytest.raises(ReviewError):
        review.save(json.dumps({"id": first, "verdict": "maybe"}).encode())
    again = Review([photo(i, i % 3) for i in range(6)], tmp_path, out, 3, seed=1)
    assert again.state["verdicts"][first]["note"] == "hole at 2 o'clock unmarked"
    with pytest.raises(ReviewError):
        _ = Review([photo(i, i % 3) for i in range(6)], tmp_path, out, 3, seed=2)
    moved = [photo(i, i % 3) for i in range(6)]
    for row in moved:
        row["holes"][-1]["x_px"] = 310
    with pytest.raises(ReviewError, match="other sample or marks"):
        _ = Review(moved, tmp_path, out, 3, seed=1)


def test_checked_photos_matching_a_holdout_photo_by_sha256_post_or_dhash_are_left_out() -> None:
    rows = [photo(i, 0) for i in range(5)] + [photo(5, 0, verdict="unchecked")]
    for row in rows:
        row["original_sha256"] = "e" * 64
    rows[1]["original_sha256"] = "h" * 64
    posts = {r["image_sha256"]: f"post {n}" for n, r in enumerate(rows)}
    holdout = Holdout(frozenset({rows[0]["image_sha256"], "h" * 64}), frozenset({"post 2"}), frozenset({0}))
    dhashes = {rows[3]["image"]: 0b111, rows[4]["image"]: 2**64 - 1}
    kept = outside_holdout(rows, posts, holdout, lambda r: dhashes[r["image"]])
    assert [r["image"] for r in kept] == ["images/0004.jpg"]
