"""Validates a GitHub issue submitted through `.github/ISSUE_TEMPLATE/training-photo.yml` (#153).

usage: uv run python -m hole_model.training_submission check --body-file <md> --prior-issues <json>
    --issue-number <n> --out <json>
"""

import argparse
import hashlib
import io
import json
import math
import re
import sys
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import BinaryIO, NotRequired, TypedDict, cast
from urllib.parse import urlparse
from urllib.request import Request, urlopen

import numpy as np
from PIL import Image, ImageOps, UnidentifiedImageError

from hole_model.dhash import MAX_DISTANCE, distance

MAX_IMAGE_BYTES = 15 * 1024 * 1024
MIN_SIDE_PX = 64
MAX_SIDE_PX = 16000
MAX_SHOTS = 1000
ALLOWED_IMAGE_HOSTS = frozenset(
    {
        "github.com",
        "user-images.githubusercontent.com",
        "raw.githubusercontent.com",
        "private-user-images.githubusercontent.com",
    }
)
SECTION_RE = re.compile(r"^###\s+(.+?)\s*$", re.MULTILINE)
MARKDOWN_IMG_RE = re.compile(r"!\[[^\]]*\]\((https://[^)\s]+)\)")
HTML_IMG_RE = re.compile(r'<img\b[^>]*\bsrc="(https://[^"]+)"', re.IGNORECASE)
CONSENT_TICKED_RE = re.compile(r"^\s*-\s*\[[xX]\]\s+This is my own photo", re.MULTILINE)
UNUSABLE_TICKED_RE = re.compile(r"^\s*-\s*\[[xX]\]\s+Photo unusable", re.MULTILINE)
CHECK_MARKER_RE = re.compile(r"<!--\s*training-photo-check:\s*(\{[^}]+\})\s*-->")
SHA256_RE = re.compile(r"^[0-9a-f]{64}$")
DHASH_HEX_RE = re.compile(r"^[0-9a-f]{16}$")
TRUSTED_CHECK_AUTHORS = frozenset({"github-actions", "github-actions[bot]"})


class SubmissionError(ValueError):
    """Raised when a training-photo submission fails validation."""


class ShotEntry(TypedDict):
    x_px: float
    y_px: float
    diameter_px: NotRequired[float]
    placement: NotRequired[str]


class PayloadImage(TypedDict):
    width: int
    height: int


class SubmissionPayload(TypedDict):
    version: int
    image: PayloadImage
    shots: list[ShotEntry]
    appVersion: NotRequired[str]
    caliberMm: NotRequired[float]
    target: NotRequired[str]
    distanceM: NotRequired[float]
    proposals: NotRequired[list[object]]


@dataclass(frozen=True)
class ParsedSubmission:
    """Validated fields parsed from a training-photo GitHub issue body."""

    image_url: str
    unusable: bool
    payload: SubmissionPayload


@dataclass(frozen=True)
class CheckedImage:
    """Decoded image metadata and hashes for duplicate and holdout checks."""

    width: int
    height: int
    sha256: str
    dhash_int: int


def split_sections(body: str) -> dict[str, str]:
    """Splits a GitHub issue-form Markdown body into `heading -> content` pairs."""
    matches = list(SECTION_RE.finditer(body))
    sections: dict[str, str] = {}
    for idx, match in enumerate(matches):
        start = match.end()
        end = matches[idx + 1].start() if idx + 1 < len(matches) else len(body)
        sections[match.group(1).strip()] = body[start:end].strip()
    return sections


def extract_image_urls(photo_section: str) -> list[str]:
    """All distinct HTTPS image URLs found in the Photo section (Markdown or HTML img tags)."""
    urls: list[str] = []
    for regex in (MARKDOWN_IMG_RE, HTML_IMG_RE):
        for url in cast("list[str]", regex.findall(photo_section)):
            if url not in urls:
                urls.append(url)
    return urls


def strip_code_fence(text: str) -> str:
    """Removes an optional surrounding triple-backtick fence from a JSON textarea value."""
    stripped = text.strip()
    if stripped.startswith("```"):
        lines = stripped.splitlines()
        if len(lines) >= 2 and lines[-1].strip() == "```":  # noqa: PLR2004
            return "\n".join(lines[1:-1]).strip()
    return stripped


def check_diameter(idx: int, diameter: object) -> None:
    """Raises `SubmissionError` unless the optional `diameter_px` of shot `idx` is a finite positive number."""
    if diameter is not None and (
        not isinstance(diameter, (int, float)) or isinstance(diameter, bool) or not 0 < diameter < math.inf
    ):
        raise SubmissionError(f"Shot {idx} diameter_px must be a finite positive number.")


def validate_payload(raw: object) -> SubmissionPayload:
    """Validates the shot-data JSON structure and coordinate bounds."""
    if not isinstance(raw, dict):
        raise SubmissionError("Shot data must be a JSON object.")
    data = cast("dict[str, object]", raw)
    if data.get("version") != 1:
        raise SubmissionError("Shot data version must be 1.")
    image = data.get("image")
    if not isinstance(image, dict):
        raise SubmissionError("Shot data must include image width and height.")
    img = cast("dict[str, object]", image)
    width = img.get("width")
    height = img.get("height")
    if (
        not isinstance(width, int)
        or isinstance(width, bool)
        or not isinstance(height, int)
        or isinstance(height, bool)
        or not (MIN_SIDE_PX <= width <= MAX_SIDE_PX)
        or not (MIN_SIDE_PX <= height <= MAX_SIDE_PX)
    ):
        raise SubmissionError(f"Image dimensions must be integers between {MIN_SIDE_PX} and {MAX_SIDE_PX} px.")
    shots_obj = data.get("shots")
    if not isinstance(shots_obj, list):
        raise SubmissionError(f"Shot data must contain between 1 and {MAX_SHOTS} shots.")
    shots_list = cast("list[object]", shots_obj)
    if not (1 <= len(shots_list) <= MAX_SHOTS):
        raise SubmissionError(f"Shot data must contain between 1 and {MAX_SHOTS} shots.")
    for idx, entry in enumerate(shots_list, 1):
        if not isinstance(entry, dict):
            raise SubmissionError(f"Shot {idx} must be an object.")
        shot = cast("dict[str, object]", entry)
        x = shot.get("x_px")
        y = shot.get("y_px")
        if (
            not isinstance(x, (int, float))
            or isinstance(x, bool)
            or not isinstance(y, (int, float))
            or isinstance(y, bool)
            or not (0 <= float(x) <= width)
            or not (0 <= float(y) <= height)
        ):
            raise SubmissionError(f"Shot {idx} coordinates are outside the image bounds.")
        check_diameter(idx, shot.get("diameter_px"))
    return cast("SubmissionPayload", cast("object", data))


def parse_submission_body(body: str) -> ParsedSubmission:
    """Validates consent, single image attachment, and shot JSON from an issue body."""
    sections = split_sections(body)
    consent = sections.get("Consent and license", "")
    if not CONSENT_TICKED_RE.search(consent):
        raise SubmissionError("Consent checkbox is not checked.")
    photo_section = sections.get("Photo", "")
    urls = extract_image_urls(photo_section)
    if len(urls) != 1:
        raise SubmissionError(f"Expected exactly 1 image in the Photo section, found {len(urls)}.")
    image_url = urls[0]
    host = (urlparse(image_url).hostname or "").lower()
    if host not in ALLOWED_IMAGE_HOSTS:
        raise SubmissionError(f"Image host '{host}' is not an allowed GitHub attachment host.")
    shots_text = sections.get("Shot data (JSON)", "")
    if not shots_text:
        raise SubmissionError("Shot data (JSON) section is missing.")
    try:
        parsed_json = cast("object", json.loads(strip_code_fence(shots_text)))
    except json.JSONDecodeError as exc:
        raise SubmissionError(f"Shot data is not valid JSON: {exc.msg}.") from exc
    payload = validate_payload(parsed_json)
    unusable = bool(UNUSABLE_TICKED_RE.search(sections.get("Optional flags", "")))
    return ParsedSubmission(image_url=image_url, unusable=unusable, payload=payload)


def dhash_image(image: Image.Image) -> int:
    """64-bit difference hash of an already-opened Pillow image."""
    gray = np.asarray(ImageOps.exif_transpose(image).convert("L").resize((9, 8), Image.Resampling.LANCZOS))
    return sum(1 << i for i, brighter in enumerate((gray[:, :-1] > gray[:, 1:]).ravel()) if brighter)


def validate_image_bytes(
    data: bytes,
    expected_size: tuple[int, int] | None = None,
    *,
    max_bytes: int = MAX_IMAGE_BYTES,
) -> CheckedImage:
    """Verifies image size limit, decodability, bounds, and optional dimensions."""
    if not data:
        raise SubmissionError("Downloaded photo is empty.")
    if len(data) > max_bytes:
        raise SubmissionError(f"Photo exceeds maximum size ({len(data)} > {max_bytes} bytes).")
    try:
        with Image.open(io.BytesIO(data)) as raw:
            upright = ImageOps.exif_transpose(raw).convert("RGB")
            width, height = upright.size
            if not (MIN_SIDE_PX <= width <= MAX_SIDE_PX and MIN_SIDE_PX <= height <= MAX_SIDE_PX):
                raise SubmissionError(f"Photo size {width} x {height} px is outside allowed limits.")
            if expected_size is not None and (width, height) != expected_size:
                ew, eh = expected_size
                raise SubmissionError(f"Photo size {width} x {height} px does not match shot data {ew} x {eh} px.")
            image_dhash = dhash_image(upright)
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError) as exc:
        raise SubmissionError(f"Photo could not be decoded as an image: {exc}.") from exc
    return CheckedImage(
        width=width,
        height=height,
        sha256=hashlib.sha256(data).hexdigest(),
        dhash_int=image_dhash,
    )


def is_trusted_comment(comment: dict[str, object]) -> bool:
    """True when `comment` was authored by the repository's GitHub Actions bot."""
    author = comment.get("author")
    if not isinstance(author, dict):
        return False
    login = cast("dict[str, object]", author).get("login")
    return isinstance(login, str) and login.lower() in TRUSTED_CHECK_AUTHORS


def _marker_hashes(body: str, shas: set[str], dhashes: set[int]) -> None:
    for match in CHECK_MARKER_RE.finditer(body):
        try:
            meta = cast("dict[str, object]", json.loads(match.group(1)))
        except json.JSONDecodeError:
            continue
        sha = meta.get("sha256")
        if isinstance(sha, str) and SHA256_RE.fullmatch(sha):
            shas.add(sha)
        dh = meta.get("dhash")
        if isinstance(dh, str) and DHASH_HEX_RE.fullmatch(dh):
            dhashes.add(int(dh, 16))


def extract_prior_hashes(prior_issues: Sequence[dict[str, object]], current_issue: int) -> tuple[set[str], set[int]]:
    """Reads recorded `sha256` and `dhash` markers written by GitHub Actions on earlier training-photo issues."""
    shas: set[str] = set()
    dhashes: set[int] = set()
    for issue in prior_issues:
        comments = issue.get("comments")
        if issue.get("number") == current_issue or not isinstance(comments, list):
            continue
        for comment in cast("list[object]", comments):
            if not isinstance(comment, dict):
                continue
            comment_dict = cast("dict[str, object]", comment)
            if not is_trusted_comment(comment_dict):
                continue
            body = comment_dict.get("body")
            if isinstance(body, str):
                _marker_hashes(body, shas, dhashes)
    return shas, dhashes


def check_duplicate(image: CheckedImage, prior_shas: set[str], prior_dhashes: set[int]) -> None:
    """Raises `SubmissionError` if `image` matches an earlier submission by SHA-256 or dHash."""
    if image.sha256 in prior_shas or any(distance(image.dhash_int, h) <= MAX_DISTANCE for h in prior_dhashes):
        raise SubmissionError("Duplicate photo: this photo was already submitted in an earlier issue.")


def download_image(url: str, *, max_bytes: int = MAX_IMAGE_BYTES) -> bytes:
    """Downloads a GitHub attachment image with a hard byte limit."""
    parsed = urlparse(url)
    if parsed.scheme != "https" or (parsed.hostname or "").lower() not in ALLOWED_IMAGE_HOSTS:
        raise SubmissionError("Refused to download image from non-GitHub URL.")
    req = Request(url, headers={"User-Agent": "rangefoundry-training-photo-check"})  # noqa: S310
    with cast("BinaryIO", urlopen(req, timeout=30)) as resp:  # noqa: S310
        data = resp.read(max_bytes + 1)
    if len(data) > max_bytes:
        raise SubmissionError(f"Photo exceeds maximum size ({max_bytes} bytes).")
    return data


def format_pass_comment(parsed: ParsedSubmission, image: CheckedImage) -> str:
    """Issue comment written when a submission passes all automated checks."""
    marker = json.dumps({"ok": True, "sha256": image.sha256, "dhash": f"{image.dhash_int:016x}"}, sort_keys=True)
    shots = len(parsed.payload.get("shots", []))
    note = " (flagged unusable)" if parsed.unusable else ""
    return (
        f"Training photo check passed{note}: {image.width} x {image.height} px, {shots} shots, consent confirmed.\n"
        f"This submission stays out of training until reviewed by the owner.\n"
        f"<!-- training-photo-check: {marker} -->"
    )


def format_fail_comment(reason: str) -> str:
    """Issue comment written before closing a rejected submission."""
    return (
        f"Training photo check failed: {reason}\n\n"
        "Closing this issue. Fix the issue and reopen or submit again from the app."
    )


class CheckArgs(argparse.Namespace):
    """CLI arguments for `training_submission check`."""

    body_file: Path = Path()
    prior_issues: Path | None = None
    issue_number: int = 0
    out: Path = Path()


def run_check(args: CheckArgs) -> int:
    """Validates one issue and writes `{ok, comment}` JSON to `args.out`; returns 0 on pass, 1 on failure."""
    body = args.body_file.read_text(encoding="utf-8")
    prior: list[dict[str, object]] = []
    if args.prior_issues and args.prior_issues.is_file():
        prior = cast("list[dict[str, object]]", json.loads(args.prior_issues.read_text(encoding="utf-8")))
    # only a SubmissionError is a verdict; download and network errors write no result and keep the issue open
    try:
        parsed = parse_submission_body(body)
        img_size = parsed.payload["image"]
        raw_bytes = download_image(parsed.image_url)
        checked = validate_image_bytes(raw_bytes, expected_size=(img_size["width"], img_size["height"]))
        shas, dhashes = extract_prior_hashes(prior, args.issue_number)
        check_duplicate(checked, shas, dhashes)
        result = {"ok": True, "comment": format_pass_comment(parsed, checked)}
        exit_code = 0
    except SubmissionError as exc:
        result = {"ok": False, "comment": format_fail_comment(str(exc))}
        exit_code = 1
    _ = args.out.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    print(result["comment"])
    return exit_code


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Validate a training-photo GitHub issue submission.")
    sub = parser.add_subparsers(dest="command", required=True)
    chk = sub.add_parser("check", help="Validate an issue body and attached photo.")
    _ = chk.add_argument("--body-file", type=Path, required=True)
    _ = chk.add_argument("--prior-issues", type=Path)
    _ = chk.add_argument("--issue-number", type=int, default=0)
    _ = chk.add_argument("--out", type=Path, required=True)
    parsed_args = parser.parse_args(argv, CheckArgs())
    sys.exit(run_check(parsed_args))


if __name__ == "__main__":
    main()
