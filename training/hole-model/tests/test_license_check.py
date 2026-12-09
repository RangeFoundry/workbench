from pathlib import Path
from textwrap import dedent

from hole_model.license_check import findings

PROJECT = Path(__file__).parent.parent


def test_the_project_passes() -> None:
    assert findings(PROJECT) == []


def test_a_lockfile_naming_ultralytics_fails() -> None:
    assert findings(PROJECT / "tests" / "fixtures" / "ultralytics-lock") == ["uv.lock: ultralytics"]


def test_a_pyproject_naming_a_banned_package_fails(tmp_path: Path) -> None:
    _ = (tmp_path / "pyproject.toml").write_text(
        dedent("""\
            [project]
            dependencies = ["Ultralytics>=8", "torchvision==0.30.0", "timm", "huggingface_hub", "numpy"]
            [dependency-groups]
            dev = ["safetensors"]
        """)
    )
    assert findings(tmp_path) == [
        "pyproject.toml: Ultralytics>=8",
        "pyproject.toml: torchvision==0.30.0",
        "pyproject.toml: timm",
        "pyproject.toml: huggingface_hub",
        "pyproject.toml: safetensors",
    ]


def test_a_lockfile_naming_a_model_zoo_package_fails(tmp_path: Path) -> None:
    names = ("torchvision", "timm", "huggingface-hub", "safetensors", "numpy")
    _ = (tmp_path / "uv.lock").write_text("".join(f'[[package]]\nname = "{n}"\nversion = "1.0"\n' for n in names))
    assert findings(tmp_path) == [
        "uv.lock: huggingface-hub",
        "uv.lock: safetensors",
        "uv.lock: timm",
        "uv.lock: torchvision",
    ]


def test_pretrained_imports_and_checkpoint_loads_fail(tmp_path: Path) -> None:
    _ = (tmp_path / "net.py").write_text(
        dedent("""\
            import timm
            from torchvision import models
            from torchvision.models import resnet18
            from ultralytics import YOLO
            import torchvision.transforms
            state = torch.load('foreign.pt')
            torch.hub.load_state_dict_from_url('https://example.org/w.pth')
        """)
    )
    _ = (tmp_path / "foreign.pt").write_bytes(b"")
    assert findings(tmp_path) == [
        "foreign.pt: a weight file; the project only writes its own to runs/",
        "net.py:1: timm",
        "net.py:2: torchvision.models",
        "net.py:3: torchvision.models",
        "net.py:4: ultralytics",
        "net.py:6: torch.load",
        "net.py:7: load_state_dict_from_url()",
        "net.py:7: torch.hub",
    ]


def test_model_zoo_use_after_a_plain_import_or_an_alias_fails(tmp_path: Path) -> None:
    _ = (tmp_path / "net.py").write_text(
        dedent("""\
            import torch
            import torchvision
            m = torch.hub.load("ultralytics/yolov5", "yolov5s")
            r = torchvision.models.resnet18(weights="DEFAULT")
            import torch as t
            import torchvision.models as tvm
            from torch import load as read
            t.hub.list('x')
            tvm.vgg11()
            read('w')
            t.onnx.export
        """)
    )
    assert findings(tmp_path) == [
        "net.py:3: torch.hub",
        "net.py:4: torchvision.models",
        "net.py:6: torchvision.models",
        "net.py:7: torch.load",
        "net.py:8: torch.hub",
        "net.py:9: torchvision.models",
        "net.py:10: torch.load",
    ]


def test_an_alias_from_any_scope_resolves_to_every_module_it_names(tmp_path: Path) -> None:
    _ = (tmp_path / "net.py").write_text(
        "import torch as t\ndef wait():\n    import time as t\n    t.sleep(1)\nt.load('data/foreign.pt')\n"
    )
    assert findings(tmp_path) == ["net.py:5: torch.load"]


def test_an_aliased_checkpoint_download_fails(tmp_path: Path) -> None:
    _ = (tmp_path / "net.py").write_text(
        dedent("""\
            import torch
            from torch.utils.model_zoo import load_url as download
            download('https://example.org/w.pth')
            torch.onnx.export
        """)
    )
    assert findings(tmp_path) == ["net.py:3: load_url()"]


def test_weight_files_fail_in_any_case_and_container(tmp_path: Path) -> None:
    for name in ("w.PT", "w.npz", "w.bin", "w.npy", "w.pkl", "notes.txt"):
        _ = (tmp_path / name).write_bytes(b"")
    assert findings(tmp_path) == [
        f"{n}: a weight file; the project only writes its own to runs/"
        for n in ("w.PT", "w.bin", "w.npy", "w.npz", "w.pkl")
    ]


def test_only_the_untracked_project_folders_are_skipped(tmp_path: Path) -> None:
    for folder in ("data", "runs", ".venv", "src/data", "src/runs"):
        (tmp_path / folder).mkdir(parents=True)
        _ = (tmp_path / folder / "net.py").write_text("import ultralytics\n")
    assert findings(tmp_path) == ["src/data/net.py:1: ultralytics", "src/runs/net.py:1: ultralytics"]
