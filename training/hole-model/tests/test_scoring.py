import hashlib
from pathlib import Path

import numpy as np
import numpy.typing as npt
import pytest
from PIL import Image

from hole_model.scoring import score
from hole_model.splits import REAL_CONFIRMED, SYNTHETIC, Photo, SplitError


def test_scoring_without_a_scored_photo_fails(tmp_path: Path) -> None:
    empty = np.zeros((0, 2), np.float32)
    unscored = Photo(
        tmp_path / "a.png",
        "a" * 64,
        "day 1",
        scored=False,
        diameter=16.0,
        holes=empty,
        data=SYNTHETIC,
        masked=np.zeros((0, 4), np.float32),
    )
    for photos in ([], [unscored]):
        with pytest.raises(SplitError, match=r"^no photo to score: scoring needs at least one photo marked usable"):
            _ = score(lambda x: np.squeeze(x, (0, 1)), photos, [0.5])


def test_scoring_gives_the_recall_of_touching_close_and_isolated_holes_by_spacing(tmp_path: Path) -> None:
    Image.new("RGB", (128, 80)).save(tmp_path / "a.png")
    # a touching pair, a hole 26 px from it and one far off; the last two are masked and left out
    holes = [[20, 20], [30, 20], [56, 20], [100, 60], [120, 10], [124, 10]]
    photo = Photo(
        tmp_path / "a.png",
        hashlib.sha256((tmp_path / "a.png").read_bytes()).hexdigest(),
        "post",
        scored=True,
        diameter=16.0,
        holes=np.array(holes, np.float32),
        data=REAL_CONFIRMED,
        masked=np.array([[116, 4, 12, 12]], np.float32),
    )

    def heat(x: npt.NDArray[np.float32]) -> npt.NDArray[np.float32]:
        # marks on the first touching hole and on the close one, at the output stride of 2
        out = np.zeros((x.shape[2] // 2, x.shape[3] // 2), np.float32)
        out[10, 10] = out[10, 28] = 1.0
        return out

    result = score(heat, [photo], [0.5])[0]
    assert result["holes"] == 4
    assert result["recall"] == 0.5
    assert (result["recallTouching"], result["recallClose"], result["recallIsolated"]) == (0.5, 1.0, 0.0)
