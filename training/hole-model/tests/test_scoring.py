from pathlib import Path

import numpy as np
import pytest

from hole_model.scoring import score
from hole_model.splits import SYNTHETIC, Photo, SplitError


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
