from __future__ import annotations

from pathlib import Path

from PIL import Image


_RUNTIME_FILES = {"app.py", "launcher.py", "brand.py"}
_RUNTIME_PREFIXES = (
    "buddy/",
    "channels/",
    "ui/",
)


def _read(path: str) -> str:
    if path in _RUNTIME_FILES or path.startswith(_RUNTIME_PREFIXES):
        path = f"src/row_bot/{path}"
    return Path(path).read_text(encoding="utf-8")


def _alpha_bbox(path: Path) -> tuple[int, int, int, int]:
    image = Image.open(path).convert("RGBA")
    bbox = image.getchannel("A").getbbox()
    assert bbox is not None
    return bbox


def test_row_bot_glyph_assets_have_no_transparent_padding():
    for path in (
        Path("static") / "row_bot_glyph_256.png",
    ):
        image = Image.open(path).convert("RGBA")
        assert image.getchannel("A").getbbox() == (0, 0, image.width, image.height)

    for path in (Path("row-bot.ico"), Path("static") / "favicon.ico"):
        image = Image.open(path).convert("RGBA")
        left, _top, right, _bottom = _alpha_bbox(path)
        assert left == 0
        assert right == image.width
