#!/usr/bin/env python3
"""Derives every OG icon asset from the approved v4 artwork.

The source is a square, opaque 1024px render. Android legacy icons use the
whole square; adaptive icons keep the artwork inside the 66dp safe zone on a
transparent foreground and let the dark backdrop come from the background
layer. Nothing is stretched: every destination is square and gets the same
aspect-preserving LANCZOS resize.

Usage:
    py -3.12 docs/media/make-icon-assets.py
"""

from __future__ import annotations

import argparse
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
DEFAULT_SOURCE = HERE / "og-icon.png"

# The artwork's ink bounds in the 1024px source (measured, not guessed).
INK_BOX = (143, 127, 880, 882)
BACKGROUND = "#062116"
ADAPTIVE_SAFE_FRACTION = 0.61  # 66dp of the 108dp adaptive canvas

LEGACY_SIZES = {
    "mipmap-mdpi": 48,
    "mipmap-hdpi": 72,
    "mipmap-xhdpi": 96,
    "mipmap-xxhdpi": 144,
    "mipmap-xxxhdpi": 192,
}
FOREGROUND_SIZES = {
    "mipmap-mdpi": 108,
    "mipmap-hdpi": 162,
    "mipmap-xhdpi": 216,
    "mipmap-xxhdpi": 324,
    "mipmap-xxxhdpi": 432,
}


def load_source(path: Path) -> Image.Image:
    image = Image.open(path).convert("RGB")
    if image.width != image.height:
        raise ValueError(f"Source icon must be square, got {image.size}")
    return image.resize((1024, 1024), Image.Resampling.LANCZOS)


def radial_fade(size: int) -> Image.Image:
    """Alpha mask: solid over the safe area, soft before the adaptive edge."""
    scale = 4
    big = size * scale
    mask = Image.new("L", (big, big), 0)
    pixels = mask.load()
    centre = (big - 1) / 2
    inner = big * 0.36
    outer = big * 0.49
    for y in range(big):
        dy = y - centre
        for x in range(big):
            dx = x - centre
            distance = (dx * dx + dy * dy) ** 0.5
            if distance <= inner:
                alpha = 255
            elif distance >= outer:
                alpha = 0
            else:
                alpha = int(255 * (outer - distance) / (outer - inner))
            pixels[x, y] = alpha
    return mask.resize((size, size), Image.Resampling.LANCZOS)


def foreground_master(source: Image.Image) -> Image.Image:
    box = INK_BOX
    artwork = source.crop(box)
    safe = int(1024 * ADAPTIVE_SAFE_FRACTION)
    ratio = min(safe / artwork.width, safe / artwork.height)
    size = (round(artwork.width * ratio), round(artwork.height * ratio))
    artwork = artwork.resize(size, Image.Resampling.LANCZOS)

    # The source is opaque. Drop the near-black backdrop so the adaptive
    # background colour shows through, keeping the glass facets and letters.
    signal = artwork.getchannel("G").point(lambda value: max(0, min(255, (value - 36) * 8)))
    master = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
    alpha = Image.new("L", (1024, 1024), 0)
    offset = ((1024 - size[0]) // 2, (1024 - size[1]) // 2)
    master.paste(artwork, offset)
    alpha.paste(signal, offset)
    alpha = ImageChops.multiply(alpha, radial_fade(1024))
    master.putalpha(alpha)
    return master


def round_mask(size: int) -> Image.Image:
    scale = 4
    big = size * scale
    mask = Image.new("L", (big, big), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, big - 1, big - 1), fill=255)
    return mask.resize((size, size), Image.Resampling.LANCZOS)


def rounded_web_icon(source: Image.Image, size: int, radius_ratio: float = 0.22) -> Image.Image:
    icon = source.resize((size, size), Image.Resampling.LANCZOS).convert("RGBA")
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        (0, 0, size - 1, size - 1), radius=int(size * radius_ratio), fill=255
    )
    icon.putalpha(mask)
    return icon


def write_assets(source: Image.Image, root: Path) -> list[Path]:
    written: list[Path] = []
    res = root / "android" / "app" / "src" / "main" / "res"
    foreground = foreground_master(source)

    for folder, size in LEGACY_SIZES.items():
        target_dir = res / folder
        target_dir.mkdir(parents=True, exist_ok=True)
        square = source.resize((size, size), Image.Resampling.LANCZOS)
        path = target_dir / "ic_launcher.png"
        square.save(path, optimize=True)
        written.append(path)

        circle = square.convert("RGBA")
        circle.putalpha(round_mask(size))
        path = target_dir / "ic_launcher_round.png"
        circle.save(path, optimize=True)
        written.append(path)

    for folder, size in FOREGROUND_SIZES.items():
        path = res / folder / "ic_launcher_foreground.png"
        foreground.resize((size, size), Image.Resampling.LANCZOS).save(path, optimize=True)
        written.append(path)

    colour_path = res / "values" / "ic_launcher_background.xml"
    colour_path.write_text(
        '<?xml version="1.0" encoding="utf-8"?>\n'
        "<resources>\n"
        f'    <color name="ic_launcher_background">{BACKGROUND}</color>\n'
        "</resources>\n",
        encoding="utf-8",
    )
    written.append(colour_path)

    public = root / "public"
    for name, size in (("favicon.png", 192), ("apple-touch-icon.png", 180)):
        path = public / name
        rounded_web_icon(source, size).save(path, optimize=True)
        written.append(path)

    # Vite hashes this one so the in-app mark keeps the correct relative URL
    # inside the Capacitor bundle as well as on the web.
    assets = root / "src" / "assets"
    assets.mkdir(parents=True, exist_ok=True)
    path = assets / "og-mark.png"
    rounded_web_icon(source, 192).save(path, optimize=True)
    written.append(path)

    return written


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=DEFAULT_SOURCE)
    args = parser.parse_args()
    if not args.source.exists():
        print(f"Missing source artwork: {args.source}")
        return 1
    source = load_source(args.source)
    written = write_assets(source, ROOT)
    for path in written:
        print(f"wrote {path.relative_to(ROOT)}")
    print(f"{len(written)} icon assets written")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
