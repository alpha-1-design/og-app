#!/usr/bin/env python3
"""Renders OG's explainer motion graphic.

A design animation, not a screen recording: the app's real palette, type and
module accents, drawn with Pillow so it can be regenerated without a device.

Usage (needs pillow and ffmpeg on PATH, or set FFMPEG):
    python docs/media/make-explainer.py --ffmpeg /path/to/ffmpeg

Outputs (next to this script):
    og-explainer.mp4         900x1200, 24 fps, H.264
    og-explainer.gif         450x600, 12 fps, looping preview for the README
    og-explainer-poster.png  the end card
"""

from __future__ import annotations

import argparse
import math
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = Path(__file__).resolve().parent
FONT_PATH = Path(__file__).with_name("InterVar.ttf")

WIDTH, HEIGHT = 900, 1200
FPS = 24
DURATION = 12.0
FRAMES = int(FPS * DURATION)

# Palette from src/styles/tokens.css, light theme.
BG = (243, 241, 234)
SURFACE = (251, 250, 246)
CARD = (255, 253, 248)
TEXT = (37, 41, 35)
TEXT_2 = (73, 82, 71)
MUTED = (105, 112, 100)
BORDER = (35, 42, 34, 28)
ACCENT = (73, 104, 79)
ACCENT_INK = (66, 100, 71)
CREAM = (244, 241, 232)

NOTES = (111, 137, 116)
FILES = (109, 142, 155)
MUSIC = (111, 158, 150)
MOVIES = (183, 143, 90)
PHOTOS = (130, 150, 109)

_fonts: dict[tuple[int, str], ImageFont.FreeTypeFont] = {}


def font(size: int, weight: str = "Regular") -> ImageFont.FreeTypeFont:
    key = (size, weight)
    if key not in _fonts:
        loaded = ImageFont.truetype(str(FONT_PATH), size)
        try:
            loaded.set_variation_by_name(weight)
        except Exception:  # pragma: no cover - static fallback font
            pass
        _fonts[key] = loaded
    return _fonts[key]


def clamp(value: float, low: float = 0.0, high: float = 1.0) -> float:
    return max(low, min(high, value))


def progress(t: float, start: float, end: float) -> float:
    if end <= start:
        return 1.0 if t >= end else 0.0
    return clamp((t - start) / (end - start))


def ease_out(value: float) -> float:
    return 1 - (1 - value) ** 3


def ease_in_out(value: float) -> float:
    return value * value * (3 - 2 * value)


def overshoot(value: float, amount: float = 1.70158) -> float:
    v = value - 1
    return 1 + v * v * ((amount + 1) * v + amount)


def mix(a: tuple[int, int, int], b: tuple[int, int, int], amount: float) -> tuple[int, int, int]:
    return tuple(int(a[i] + (b[i] - a[i]) * amount) for i in range(3))  # type: ignore[return-value]


def backdrop() -> Image.Image:
    """Cream base with slow colour pools from the app's gate backdrop."""
    small = Image.new("RGB", (WIDTH // 6, HEIGHT // 6), BG)
    draw = ImageDraw.Draw(small, "RGBA")
    pools = [
        (0.18, 0.26, 0.46, (127, 160, 138, 70)),
        (0.86, 0.42, 0.40, (201, 168, 119, 52)),
        (0.52, 0.82, 0.52, (95, 135, 148, 46)),
    ]
    sw, sh = small.size
    for cx, cy, radius, colour in pools:
        r = radius * sw
        draw.ellipse((cx * sw - r, cy * sh - r, cx * sw + r, cy * sh + r), fill=colour)
    return small.filter(ImageFilter.GaussianBlur(24)).resize((WIDTH, HEIGHT), Image.LANCZOS)


def layer() -> Image.Image:
    return Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))


def paste(base: Image.Image, art: Image.Image, alpha: float = 1.0) -> None:
    if alpha <= 0.001:
        return
    if alpha < 1.0:
        art = art.copy()
        art.putalpha(art.getchannel("A").point(lambda v: int(v * alpha)))
    base.alpha_composite(art)


def text(
    draw: ImageDraw.ImageDraw,
    xy: tuple[float, float],
    content: str,
    size: int,
    weight: str = "Regular",
    fill: tuple[int, int, int] = TEXT,
    anchor: str = "mm",
    spacing: float = 0.0,
) -> None:
    """Draws text with optional letter spacing (Pillow has no tracking)."""
    selected = font(size, weight)
    if not spacing:
        draw.text(xy, content, font=selected, fill=fill, anchor=anchor)
        return
    widths = [draw.textlength(ch, font=selected) for ch in content]
    total = sum(widths) + spacing * (len(content) - 1)
    x = xy[0] - total / 2 if anchor[0] == "m" else xy[0] - total if anchor[0] == "r" else xy[0]
    y = xy[1]
    for ch, width in zip(content, widths):
        draw.text((x, y), ch, font=selected, fill=fill, anchor="l" + anchor[1])
        x += width + spacing


def rounded(draw: ImageDraw.ImageDraw, box, radius: int, fill, outline=BORDER, width: int = 2) -> None:
    draw.rounded_rectangle(box, radius=radius, fill=fill, outline=outline, width=width)


def icon(draw: ImageDraw.ImageDraw, kind: str, cx: float, cy: float, size: float, colour) -> None:
    """Small geometric module marks, drawn rather than font glyphs."""
    s = size
    if kind == "notes":
        for i in range(3):
            y = cy - s * 0.28 + i * s * 0.28
            draw.rounded_rectangle((cx - s * 0.34, y, cx + s * (0.34 if i < 2 else 0.1), y + s * 0.08), radius=s * 0.04, fill=colour)
    elif kind == "files":
        draw.rounded_rectangle((cx - s * 0.38, cy - s * 0.3, cx + s * 0.38, cy + s * 0.32), radius=s * 0.1, outline=colour, width=max(2, int(s * 0.08)))
        draw.rounded_rectangle((cx - s * 0.38, cy - s * 0.38, cx - s * 0.08, cy - s * 0.18), radius=s * 0.06, fill=colour)
    elif kind == "music":
        draw.ellipse((cx - s * 0.36, cy + s * 0.06, cx - s * 0.12, cy + s * 0.3), fill=colour)
        draw.ellipse((cx + s * 0.04, cy - s * 0.06, cx + s * 0.28, cy + s * 0.18), fill=colour)
        draw.line((cx - s * 0.12, cy + s * 0.18, cx - s * 0.12, cy - s * 0.34), fill=colour, width=max(2, int(s * 0.07)))
        draw.line((cx + s * 0.28, cy + s * 0.06, cx + s * 0.28, cy - s * 0.42), fill=colour, width=max(2, int(s * 0.07)))
        draw.line((cx - s * 0.12, cy - s * 0.34, cx + s * 0.28, cy - s * 0.42), fill=colour, width=max(2, int(s * 0.07)))
    elif kind == "movies":
        draw.rounded_rectangle((cx - s * 0.4, cy - s * 0.3, cx + s * 0.4, cy + s * 0.3), radius=s * 0.12, outline=colour, width=max(2, int(s * 0.08)))
        draw.polygon([(cx - s * 0.08, cy - s * 0.14), (cx + s * 0.2, cy), (cx - s * 0.08, cy + s * 0.14)], fill=colour)
    elif kind == "photos":
        draw.rounded_rectangle((cx - s * 0.38, cy - s * 0.34, cx + s * 0.38, cy + s * 0.34), radius=s * 0.12, outline=colour, width=max(2, int(s * 0.08)))
        draw.ellipse((cx - s * 0.2, cy - s * 0.16, cx - s * 0.02, cy + s * 0.02), fill=colour)
        draw.polygon([(cx - s * 0.26, cy + s * 0.22), (cx - s * 0.02, cy - s * 0.02), (cx + s * 0.3, cy + s * 0.24)], fill=colour)
    elif kind == "home":
        draw.polygon([(cx, cy - s * 0.4), (cx + s * 0.4, cy), (cx - s * 0.4, cy)], fill=colour)
        draw.rounded_rectangle((cx - s * 0.26, cy, cx + s * 0.26, cy + s * 0.34), radius=s * 0.06, fill=colour)


def mark(art: Image.Image, cx: float, cy: float, size: float, scale: float = 1.0) -> None:
    draw = ImageDraw.Draw(art)
    s = size * scale
    box = (cx - s / 2, cy - s / 2, cx + s / 2, cy + s / 2)
    draw.rounded_rectangle(box, radius=s * 0.26, fill=ACCENT)
    text(draw, (cx, cy + s * 0.02), "OG", int(s * 0.42), "Bold", CREAM, "mm", spacing=-1.5)


# ---- scenes -----------------------------------------------------------------


def scene_intro(frame: Image.Image, t: float) -> None:
    art = layer()
    draw = ImageDraw.Draw(art)
    appear = ease_out(progress(t, 0.15, 0.75))
    scale = 0.72 + 0.28 * overshoot(progress(t, 0.15, 0.95), 1.2)
    mark(art, WIDTH / 2, 236, 148, scale)
    if appear:
        text(draw, (WIDTH / 2, 330), "PRIVATE  LIBRARY", 20, "SemiBold", MUTED, "mm", spacing=6)

    lines = [("Your library.", 448), ("Nobody else's.", 530)]
    for index, (line, y) in enumerate(lines):
        start = 0.5 + index * 0.18
        p = ease_out(progress(t, start, start + 0.7))
        if p <= 0:
            continue
        text(draw, (WIDTH / 2, y + 26 * (1 - p)), line, 66, "Bold", TEXT, "mm")

    p = ease_out(progress(t, 1.05, 1.7))
    if p > 0:
        text(draw, (WIDTH / 2, 616 + 36 * (1 - p)), "Notes, files, music and films, indexed on this phone.", 26, "Regular", MUTED, "mm")

    # Fade the whole intro out before the module cards arrive.
    out = 1 - ease_in_out(progress(t, 2.15, 2.6))
    paste(frame, art, min(1.0, appear if appear else 1.0) * out)


def scene_modules(frame: Image.Image, t: float) -> None:
    art = layer()
    draw = ImageDraw.Draw(art)
    cards = [
        ("home", "Home", "All in one place", NOTES),
        ("notes", "Notes", "Pinned and tagged", NOTES),
        ("files", "Files", "Photos and PDFs", FILES),
        ("music", "Music", "Albums and lyrics", MUSIC),
        ("movies", "Movies", "Films and series", MOVIES),
    ]
    positions = [(-1, 0), (0, 0), (1, 0), (-0.5, 1), (0.5, 1)]
    card_w, card_h = 266, 150
    gap_x, gap_y = 20, 22
    origin_y = 430
    for index, (kind, label, sub, colour) in enumerate(cards):
        start = 2.45 + index * 0.11
        p = progress(t, start, start + 0.55)
        if p <= 0:
            continue
        eased = ease_out(p)
        col, row = positions[index]
        cx = WIDTH / 2 + col * (card_w + gap_x)
        cy = origin_y + row * (card_h + gap_y) + (1 - eased) * 46
        box = (cx - card_w / 2, cy - card_h / 2, cx + card_w / 2, cy + card_h / 2)
        card = layer()
        card_draw = ImageDraw.Draw(card)
        rounded(card_draw, box, 22, CARD + (int(255 * eased),))
        card_draw.rounded_rectangle(
            (box[0] + 22, box[1] + 24, box[0] + 22 + 54, box[1] + 24 + 54),
            radius=16,
            fill=colour + (34,),
        )
        icon(card_draw, kind, box[0] + 22 + 27, box[1] + 24 + 27, 34, colour)
        text(card_draw, (box[0] + 92, box[1] + 40), label, 26, "SemiBold", TEXT, "lm")
        text(card_draw, (box[0] + 92, box[1] + 70), sub, 17, "Regular", MUTED, "lm")
        paste(art, card, eased)

    caption = ease_out(progress(t, 3.0, 3.5))
    if caption > 0:
        text(draw, (WIDTH / 2, 830 + 18 * (1 - caption)), "One index for everything you already own.", 26, "Regular", TEXT_2, "mm")

    # A quiet line about the lock, then the whole scene leaves.
    lock = ease_out(progress(t, 5.0, 5.5))
    if lock > 0:
        text(draw, (WIDTH / 2, 872), "Locked with your passphrase. Never uploaded.", 20, "Medium", MUTED, "mm")

    out = 1 - ease_in_out(progress(t, 5.75, 6.15))
    paste(frame, art, out)


def scene_library(frame: Image.Image, t: float) -> None:
    art = layer()
    draw = ImageDraw.Draw(art)
    enter = ease_out(progress(t, 5.9, 6.5))
    if enter <= 0:
        return
    phone_w, phone_h = 400, 620
    left = WIDTH / 2 - phone_w / 2
    top = 250 + (1 - enter) * 60
    body = layer()
    body_draw = ImageDraw.Draw(body)
    rounded(body_draw, (left, top, left + phone_w, top + phone_h), 40, CARD + (255,), BORDER, 2)
    body_draw.rounded_rectangle((left + 160, top + 14, left + 240, top + 24), radius=5, fill=(35, 42, 34, 60))
    text(body_draw, (left + 28, top + 58), "Files", 30, "Bold", TEXT, "lm")
    body_draw.ellipse((left + phone_w - 74, top + 46, left + phone_w - 46, top + 74), fill=MUSIC + (60,))
    body_draw.ellipse((left + phone_w - 46, top + 46, left + phone_w - 18, top + 74), fill=MOVIES + (60,))

    # Uniform gallery grid, the way Files opens.
    cell, gutter = 78, 12
    grid_left = left + 28
    grid_top = top + 96
    tones = [PHOTOS, FILES, NOTES, MOVIES, MUSIC, FILES, PHOTOS, NOTES]
    for index in range(8):
        appear = ease_out(progress(t, 6.05 + index * 0.07, 6.45 + index * 0.07))
        row, col = divmod(index, 4)
        x = grid_left + col * (cell + gutter)
        y = grid_top + row * (cell + gutter) + (1 - appear) * 18
        tone = tones[index]
        body_draw.rounded_rectangle((x, y, x + cell, y + cell), radius=14, fill=mix(CARD, tone, 0.22) + (int(240 * appear),))
        body_draw.ellipse((x + 12, y + 12, x + 28, y + 28), fill=tone + (int(150 * appear),))
        body_draw.rounded_rectangle((x + 10, y + cell - 26, x + cell - 22, y + cell - 16), radius=4, fill=(35, 42, 34, int(70 * appear)))

    # Bottom navigation: five dots for the five destinations.
    nav_y = top + phone_h - 54
    for index in range(5):
        cx = left + 56 + index * 72
        active = index == 2
        body_draw.rounded_rectangle((cx - 26, nav_y - 20, cx + 26, nav_y + 20), radius=14, fill=(ACCENT + (36,)) if active else (0, 0, 0, 0))
        body_draw.ellipse((cx - 7, nav_y - 7, cx + 7, nav_y + 7), fill=(ACCENT if active else MUTED) + (220,))
    paste(art, body, enter)

    copy = ease_out(progress(t, 6.6, 7.1))
    if copy > 0:
        text(draw, (WIDTH / 2, 920), "Files, photos, music, films.", 30, "SemiBold", TEXT, "mm")
        text(draw, (WIDTH / 2, 962), "Organised where they already live.", 22, "Regular", MUTED, "mm")
    out = 1 - ease_in_out(progress(t, 8.55, 8.95))
    paste(frame, art, out)


def scene_privacy(frame: Image.Image, t: float) -> None:
    art = layer()
    draw = ImageDraw.Draw(art)
    p = ease_out(progress(t, 8.7, 9.25))
    if p <= 0:
        return
    cx = WIDTH / 2
    # Padlock ring.
    ring = 118
    draw.ellipse((cx - ring, 392 - ring, cx + ring, 392 + ring), outline=ACCENT + (60,), width=3)
    draw.rounded_rectangle((cx - 34, 392 - 6, cx + 34, 392 + 60), radius=12, fill=ACCENT)
    draw.arc((cx - 26, 392 - 52, cx + 26, 392 + 12), 180, 360, fill=ACCENT, width=11)
    draw.ellipse((cx - 6, 392 + 18, cx + 6, 392 + 30), fill=CREAM)

    for index, line in enumerate(["No account.", "No cloud. No telemetry."]):
        start = 8.9 + index * 0.16
        q = ease_out(progress(t, start, start + 0.6))
        if q > 0:
            text(draw, (cx, 592 + index * 70 + 22 * (1 - q)), line, 52, "Bold", TEXT, "mm")

    q = ease_out(progress(t, 9.5, 10.0))
    if q > 0:
        text(draw, (cx, 762), "Your files stay on your phone.", 24, "Regular", MUTED, "mm")

    out = 1 - ease_in_out(progress(t, 10.15, 10.55))
    paste(frame, art, out)


def scene_end(frame: Image.Image, t: float) -> None:
    art = layer()
    draw = ImageDraw.Draw(art)
    p = ease_out(progress(t, 10.5, 11.05))
    if p <= 0:
        return
    scale = 0.9 + 0.1 * overshoot(progress(t, 10.5, 11.2), 1.1)
    mark(art, WIDTH / 2, 470, 148, scale)
    text(draw, (WIDTH / 2, 620), "Local-first library for Android", 30, "SemiBold", TEXT, "mm")
    text(draw, (WIDTH / 2, 670), "Your files never leave the device.", 22, "Regular", MUTED, "mm")
    paste(frame, art, ease_out(progress(t, 10.6, 11.2)))


SCENES = (scene_intro, scene_modules, scene_library, scene_privacy, scene_end)


def render_frames(target: Path) -> None:
    base = backdrop()
    for index in range(FRAMES):
        t = index / FPS
        frame = base.copy().convert("RGBA")
        for scene in SCENES:
            scene(frame, t)
        frame.convert("RGB").save(target / f"frame-{index:04d}.png", optimize=False)
    poster = base.copy().convert("RGBA")
    for scene in SCENES:
        scene(poster, DURATION - 0.05)
    poster.convert("RGB").save(HERE / "og-explainer-poster.png")


def encode(frames: Path, ffmpeg: str) -> None:
    subprocess.run(
        [
            ffmpeg, "-y", "-loglevel", "error",
            "-framerate", str(FPS), "-i", str(frames / "frame-%04d.png"),
            "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20",
            "-movflags", "+faststart", str(HERE / "og-explainer.mp4"),
        ],
        check=True,
    )
    palette = frames / "palette.png"
    subprocess.run(
        [
            ffmpeg, "-y", "-loglevel", "error",
            "-framerate", str(FPS), "-i", str(frames / "frame-%04d.png"),
            "-vf", "fps=12,scale=450:-1:flags=lanczos,palettegen=stats_mode=diff",
            str(palette),
        ],
        check=True,
    )
    subprocess.run(
        [
            ffmpeg, "-y", "-loglevel", "error",
            "-framerate", str(FPS), "-i", str(frames / "frame-%04d.png"),
            "-i", str(palette),
            "-lavfi", "fps=12,scale=450:-1:flags=lanczos[x];[x][1:v]paletteuse=dither=sierra2_4a",
            "-loop", "0", str(HERE / "og-explainer.gif"),
        ],
        check=True,
    )


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--ffmpeg", default=shutil.which("ffmpeg"), help="path to ffmpeg")
    args = parser.parse_args()
    if not FONT_PATH.exists():
        print(f"Missing font: {FONT_PATH}", file=sys.stderr)
        return 1

    with tempfile.TemporaryDirectory(prefix="og-explainer-") as temp:
        frames = Path(temp)
        print(f"Rendering {FRAMES} frames at {WIDTH}x{HEIGHT}…")
        render_frames(frames)
        if args.ffmpeg:
            print("Encoding MP4 and GIF…")
            encode(frames, args.ffmpeg)
            print(f"Wrote {HERE / 'og-explainer.mp4'}, {HERE / 'og-explainer.gif'} and the poster.")
        else:
            print("ffmpeg not found: frames rendered, nothing encoded.", file=sys.stderr)
            return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
