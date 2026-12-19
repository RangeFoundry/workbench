"""Tests for GitHub training-photo submission validation and local review collection (#153)."""

import hashlib
import io
import json
from pathlib import Path
from urllib.error import URLError

import pytest
from PIL import Image, ImageDraw

from hole_model.collect_submissions import CollectOptions, SubmissionIssue, cap_by_contributor, collect
from hole_model.dhash import dhash
from hole_model.real_photos import Holdout, convert
from hole_model.training_submission import (
    CheckArgs,
    SubmissionError,
    check_duplicate,
    extract_prior_hashes,
    format_pass_comment,
    parse_submission_body,
    run_check,
    validate_image_bytes,
)


def make_jpeg(seed: int, size: tuple[int, int] = (200, 160)) -> bytes:
    img = Image.new("RGB", size, (240, 240, 240))
    draw = ImageDraw.Draw(img)
    draw.rectangle([10 + (seed * 17) % 80, 10, 80 + (seed * 13) % 90, 90], fill=(30, 30, 30))
    draw.ellipse([20 + (seed * 23) % 100, 70, 50 + (seed * 23) % 100, 100], fill=(10, 10, 10))
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=90)
    return buf.getvalue()


def make_issue_body(
    *,
    image_md: str = "![target](https://github.com/user-attachments/assets/abc-123)",
    consent: bool = True,
    unusable: bool = False,
    shots_json: str | None = None,
) -> str:
    payload = shots_json or json.dumps(
        {
            "version": 1,
            "appVersion": "0.2.0",
            "image": {"width": 200, "height": 160},
            "caliberMm": 7.82,
            "shots": [{"x_px": 50.0, "y_px": 40.0, "diameter_px": 14.0}],
            "proposals": [],
        }
    )
    tick = "x" if consent else " "
    unusable_tick = "x" if unusable else " "
    consent_line = (
        f"- [{tick}] This is my own photo, may be used to train the hole-detection model under CC0-1.0, "
        "and I understand it becomes public on GitHub."
    )
    return f"""### Photo

{image_md}

### Consent and license

{consent_line}

### Optional flags

- [{unusable_tick}] Photo unusable (do not train on this photo; keep only as a failure example)

### Context

- Caliber: 7.82 mm

### Shot data (JSON)

```json
{payload}
```
"""


def test_valid_submission_and_duplicate_detection() -> None:
    body = make_issue_body()
    parsed = parse_submission_body(body)
    assert parsed.image_url == "https://github.com/user-attachments/assets/abc-123"
    assert not parsed.unusable

    raw = make_jpeg(1)
    checked = validate_image_bytes(raw, expected_size=(200, 160))
    comment = format_pass_comment(parsed, checked)
    bad_forged = '<!-- training-photo-check: {"ok": true, "sha256": "deadbeef", "dhash": "zzzzzzzzzzzzzzzz"} -->'
    bad_hex = '<!-- training-photo-check: {"ok": true, "sha256": "not-a-sha", "dhash": "zzzzzzzzzzzzzzzz"} -->'
    prior: list[dict[str, object]] = [
        {"number": 10, "comments": [{"author": {"login": "github-actions[bot]"}, "body": comment}]},
        {
            "number": 12,
            "comments": [
                {"author": {"login": "untrusted-user"}, "body": bad_forged},
                {"author": {"login": "github-actions[bot]"}, "body": bad_hex},
            ],
        },
    ]
    shas, dhashes = extract_prior_hashes(prior, current_issue=11)
    assert "deadbeef" not in shas
    assert "not-a-sha" not in shas
    with pytest.raises(SubmissionError, match="Duplicate"):
        check_duplicate(checked, shas, dhashes)


def test_rejects_missing_consent_multiple_images_and_bad_shots() -> None:
    with pytest.raises(SubmissionError, match="Consent"):
        _ = parse_submission_body(make_issue_body(consent=False))
    with pytest.raises(SubmissionError, match="Expected exactly 1 image"):
        _ = parse_submission_body(
            make_issue_body(
                image_md=(
                    "![a](https://github.com/user-attachments/assets/1)\n"
                    "![b](https://github.com/user-attachments/assets/2)"
                )
            )
        )
    bad_shots = json.dumps({"version": 1, "image": {"width": 200, "height": 160}, "shots": [{"x_px": 999, "y_px": 10}]})
    with pytest.raises(SubmissionError, match="outside the image bounds"):
        _ = parse_submission_body(make_issue_body(shots_json=bad_shots))
    with pytest.raises(SubmissionError, match="could not be decoded"):
        _ = validate_image_bytes(b"not an image")


def test_collect_excludes_holdout_and_caps_single_contributor(tmp_path: Path) -> None:
    img_a = make_jpeg(1)
    img_b = make_jpeg(2)
    img_holdout = make_jpeg(3)
    holdout_path = tmp_path / "holdout.jpg"
    _ = holdout_path.write_bytes(img_holdout)
    holdout = Holdout(
        hashes=frozenset({hashlib.sha256(img_holdout).hexdigest()}),
        posts=frozenset(),
        dhashes=frozenset({dhash(holdout_path)}),
    )

    files = {
        "https://github.com/user-attachments/assets/a": img_a,
        "https://github.com/user-attachments/assets/b": img_b,
        "https://github.com/user-attachments/assets/h": img_holdout,
    }

    def issue(num: int, url: str, author: str, shots_json: str | None = None) -> SubmissionIssue:
        body = make_issue_body(image_md=f"![t]({url})", shots_json=shots_json)
        checked = validate_image_bytes(files[url], expected_size=(200, 160))
        comment = format_pass_comment(parse_submission_body(body), checked)
        return {
            "number": num,
            "title": f"Training photo #{num}",
            "body": body,
            "author": {"login": author},
            "comments": [{"author": {"login": "github-actions[bot]"}, "body": comment}],
        }

    no_dia_json = json.dumps(
        {"version": 1, "image": {"width": 200, "height": 160}, "shots": [{"x_px": 50.0, "y_px": 40.0}]}
    )
    issues = [
        issue(1, "https://github.com/user-attachments/assets/a", "alice", shots_json=no_dia_json),
        issue(2, "https://github.com/user-attachments/assets/b", "alice"),
        issue(3, "https://github.com/user-attachments/assets/h", "bob"),
    ]
    selected = collect(
        issues,
        CollectOptions(
            holdout=holdout,
            out=tmp_path / "out",
            fetch=files.__getitem__,
            max_contributor_share=0.2,
            existing_training_count=5,
        ),
    )
    # holdout issue #3 is excluded; alice is capped to 1 photo out of 6 retained total (floor(6 * 0.2) = 1)
    assert [r["id"] for r in selected] == ["gh-1"]
    assert selected[0]["holes"][0]["diameter_px"] == 0.0
    assert selected[0]["verdict"] == "unchecked"
    assert selected[0]["positions_status"] == "needs_review"
    assert (tmp_path / "out" / "review" / "index.html").is_file()
    assert (tmp_path / "out" / "review" / "photos" / "gh-1.jpg").is_file()
    # unrated collected rows never enter training via convert
    posts = {r["image_sha256"]: r["id"] for r in selected}
    sets, dropped = convert(selected, posts, Holdout(frozenset(), frozenset(), frozenset()), 0.2, lambda _: 0)
    assert sets == {"train": {}, "validation": {}}
    assert dropped["unchecked and neither complete nor partial"] == 1


def test_cap_by_contributor_limits_dominant_author() -> None:
    items = [("alice", i) for i in range(100)] + [("bob", 100), ("carol", 101)]
    kept = cap_by_contributor(items, max_share=0.2, existing_total=8)
    # retained total = 8 + 2 (alice) + 1 (bob) + 1 (carol) = 12; 2 / 12 = 16.7% <= 20%
    assert len(kept) == 4
    alice_kept = sum(1 for v in kept if v < 100)
    assert alice_kept == 2
    assert alice_kept / (8 + len(kept)) <= 0.2


@pytest.mark.parametrize("diameter", ['"a"', "1e999", "-1", "0", "NaN", "true"])
def test_rejects_a_diameter_that_is_not_a_finite_positive_number(diameter: str) -> None:
    shots = f'[{{"x_px": 50, "y_px": 40, "diameter_px": {diameter}}}]'
    body = make_issue_body(shots_json=f'{{"version": 1, "image": {{"width": 200, "height": 160}}, "shots": {shots}}}')
    with pytest.raises(SubmissionError, match="diameter_px must be a finite positive number"):
        _ = parse_submission_body(body)


def test_a_decompression_bomb_is_a_rejected_photo(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(Image, "MAX_IMAGE_PIXELS", 100)
    with pytest.raises(SubmissionError, match="could not be decoded"):
        _ = validate_image_bytes(make_jpeg(1))


def test_a_download_error_writes_no_result_so_the_issue_stays_open(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    def refuse(_url: str) -> bytes:
        raise URLError("offline")

    monkeypatch.setattr("hole_model.training_submission.download_image", refuse)
    body_file = tmp_path / "body.md"
    _ = body_file.write_text(make_issue_body(), encoding="utf-8")
    args = CheckArgs()
    args.body_file, args.out = body_file, tmp_path / "result.json"
    with pytest.raises(URLError):
        _ = run_check(args)
    assert not args.out.exists()

    _ = body_file.write_text(make_issue_body(consent=False), encoding="utf-8")
    assert run_check(args) == 1
    assert json.loads(args.out.read_text(encoding="utf-8"))["ok"] is False
