#!/usr/bin/env python3
"""Renders OG's explainer from real app captures.

Everything inside the phone in this clip is a screenshot of the shipped UI,
taken at 360x800 by `ci/capture-docs.py`. The only drawn elements are the
backdrop, the soft shadow, the captions and the one-shot brand animation.

Usage (needs pillow and ffmpeg on PATH, or pass --ffmpeg):
    py -3.12 docs/media/make-explainer.py

Outputs (next to this script):
    og-explainer.mp4         900x1200, 24 fps, H.264
    og-explainer.gif         360x480, 10 fps, looping preview for the README
    og-explainer-poster.png  the end card
"""

from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
FONT_PATH = HERE / "InterVar.ttf"
ICON_PATH = HERE / "og-icon.png"
STILLS = HERE / "stills"
SHOTS = ROOT / "docs" / "screenshots"

WIDTH, HEIGHT = 900, 1200
FPS = 24
DURATION = 12.0
FRAMES = int(FPS * DURATION)

PHONE_W, PHONE_H = 450, 1000
PHONE_X = (WIDTH - PHONE_W) // 2
PHONE_Y = 82
RADIUS = 44

DARK = (6, 33, 22)
CREAM = (243, 241, 234)
MUTED = (168, 196, 176)
BRAND = (34, 164, 99)

# Real app frames, in the order the story unfolds.
SCENES = [
    (1.30, 2.75, STILLS / "welcome.png", "A quiet home for everything you own."),
    (2.75, 4.05, SHOTS / "home.png", "Everything in one place."),
    (4.05, 5.35, SHOTS / "notes.png", "Notes, pinned and searchable."),
    (5.35, 6.65, SHOTS / "files.png", "Files, photos and PDFs in one grid."),
    (6.65, 7.95, SHOTS / "music.png", "Music indexed on this device."),
    (7.95, 9.35, STILLS / "player.png", "A player that follows your hand."),
    (9.35, 9.85, STILLS / "player-drag.png", "A player that follows your hand."),
    (9.85, 11.05, SHOTS / "movies.png", "Films and series, ready to resume."),
]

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


def clamp(value: float) -> float:
    return max(0.0, min(1.0, value))


def progress(t: float, start: float, end: float) -> float:
    return clamp((t - start) / (end - start))


def ease_out(value: float) -> float:
    return 1 - (1 - clamp(value)) ** 3


def ease_in_out(value: float) -> float:
    v = clamp(value)
    return v * v * (3 - 2 * v)


def backdrop() -> Image.Image:
    """Dark icon green with a low, wide glow; the app screens sit on top."""
    small = Image.new("RGB", (WIDTH // 5, HEIGHT // 5), DARK)
    draw = ImageDraw.Draw(small, "RGBA")
    sw, sh = small.size
    draw.ellipse(
        (sw * 0.1, sh * 0.05, sw * 0.9, sh * 0.85),
        fill=(25, 96, 58, 150),
    )
    base = small.filter(ImageFilter.GaussianBlur(26)).resize((WIDTH, HEIGHT), Image.LANCZOS)
    shade = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    d = ImageDraw.Draw(shade)
    d.rectangle((0, HEIGHT - 230, WIDTH, HEIGHT), fill=(2, 12, 8, 150))
    base = Image.alpha_composite(base.convert("RGBA"), shade)
    return base


def phone_mask() -> Image.Image:
    scale = 4
    big = (PHONE_W * scale, PHONE_H * scale)
    mask = Image.new("L", big, 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        (0, 0, big[0] - 1, big[1] - 1), radius=RADIUS * scale, fill=255
    )
    return mask.resize((PHONE_W, PHONE_H), Image.Resampling.LANCZOS)


def load_screens() -> dict[str, Image.Image]:
    screens: dict[str, Image.Image] = {}
    mask = phone_mask()
    for path in [entry[2] for entry in SCENES]:
        key = str(path)
        if key in screens:
            continue
        image = Image.open(path).convert("RGBA").resize(
            (PHONE_W, PHONE_H), Image.Resampling.LANCZOS
        )
        image.putalpha(mask)
        screens[key] = image
    return screens


def faded(image: Image.Image, alpha: float) -> Image.Image:
    result = image.copy()
    result.putalpha(result.getchannel("A").point(lambda value: int(value * alpha)))
    return result


def draw_phone(
    frame: Image.Image,
    screen: Image.Image,
    y_offset: float,
    alpha: float,
) -> None:
    if alpha <= 0.002:
        return
    position = (PHONE_X, int(PHONE_Y + y_offset))
    shadow = Image.new("RGBA", frame.size, (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle(
        (position[0] + 14, position[1] + 24, position[0] + PHONE_W + 14,
         position[1] + PHONE_H + 24),
        radius=RADIUS,
        fill=(0, 0, 0, int(150 * alpha)),
    )
    frame.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(26)))
    frame.alpha_composite(faded(screen, alpha), position)


def caption(frame: Image.Image, text: str, alpha: float, y: int = 1142) -> None:
    if alpha <= 0.002:
        return
    art = Image.new("RGBA", frame.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(art)
    colour = MUTED + (int(255 * alpha),)
    shadow = (0, 0, 0, int(150 * alpha))
    draw.text((WIDTH // 2 + 1, y + 2), text, font=font(27, "Medium"), fill=shadow, anchor="mm")
    draw.text((WIDTH // 2, y), text, font=font(27, "Medium"), fill=colour, anchor="mm")
    frame.alpha_composite(art)


def brand_icon(size: int) -> Image.Image:
    """Feather the icon's dark square into the backdrop for title cards."""
    icon = Image.open(ICON_PATH).convert("RGBA").resize((size, size), Image.Resampling.LANCZOS)
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        (0, 0, size - 1, size - 1), radius=int(size * 0.2), fill=255
    )
    icon.putalpha(mask.filter(ImageFilter.GaussianBlur(size * 0.035)))
    return icon


def brand(frame: Image.Image, t: float, outro: bool) -> None:
    if outro:
        appear = ease_out(progress(t, 10.95, 11.35))
        alpha = appear
        scale = 0.86 + 0.14 * ease_out(progress(t, 10.95, 11.6))
        cy = 420
    else:
        appear = ease_out(progress(t, 0.08, 0.55))
        alpha = appear * (1 - ease_in_out(progress(t, 1.05, 1.35)))
        scale = 0.82 + 0.18 * ease_out(progress(t, 0.08, 0.8))
        cy = 470
    if alpha <= 0.002:
        return
    size = int(310 * scale)
    icon = brand_icon(size)
    icon.putalpha(icon.getchannel("A").point(lambda value: int(value * alpha)))
    frame.alpha_composite(icon, ((WIDTH - size) // 2, cy - size // 2))

    art = Image.new("RGBA", frame.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(art)
    line = "Your library. Nobody else's." if not outro else "Local-first library for Android"
    sub = "Notes, files, music and films on this phone." if not outro else "Your files never leave the device."
    draw.text((WIDTH // 2, cy + 230), line, font=font(48 if outro else 44, "Bold"), fill=CREAM + (int(255 * alpha),), anchor="mm")
    draw.text((WIDTH // 2, cy + 294), sub, font=font(23, "Regular"), fill=MUTED + (int(255 * alpha),), anchor="mm")
    frame.alpha_composite(art)


def render_frame(t: float, base: Image.Image, screens: dict[str, Image.Image]) -> Image.Image:
    frame = base.copy()
    if t < 1.35:
        brand(frame, t, outro=False)
    if t >= 10.95:
        brand(frame, t, outro=True)

    for index, (start, end, path, text) in enumerate(SCENES):
        if t < start or t >= end:
            continue
        incoming = ease_out(progress(t, start, start + 0.42))
        outgoing = 1 - ease_in_out(progress(t, end - 0.42, end))
        alpha = min(incoming, outgoing)
        y = (1 - incoming) * 34 - (1 - outgoing) * 34
        draw_phone(frame, screens[str(path)], y, alpha)

        # A second screen behind the current one makes the change a true
        # crossfade rather than a cut, like switching modules in the app.
        if incoming < 1 and index > 0:
            previous = SCENES[index - 1][2]
            draw_phone(frame, screens[str(previous)], -12 * incoming, 1 - incoming)
        caption(frame, text, alpha)
        break

    # Small, steady masthead so the clip reads as OG even between scenes.
    art = Image.new("RGBA", frame.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(art)
    draw.text((WIDTH // 2, 42), "O G   ·   P R I V A T E   L I B R A R Y", font=font(15, "SemiBold"),
              fill=MUTED + (170,), anchor="mm")
    frame.alpha_composite(art)
    return frame.convert("RGB")


def render_frames(target: Path) -> None:
    base = backdrop()
    screens = load_screens()
    for index in range(FRAMES):
        render_frame(index / FPS, base, screens).save(target / f"frame-{index:04d}.png")

    poster = render_frame(DURATION - 0.08, base, screens)
    poster.save(HERE / "og-explainer-poster.png")


def encode(frames: Path, ffmpeg: str) -> None:
    subprocess.run(
        [ffmpeg, "-y", "-loglevel", "error", "-framerate", str(FPS),
         "-i", str(frames / "frame-%04d.png"), "-c:v", "libx264",
         "-pix_fmt", "yuv420p", "-crf", "20", "-movflags", "+faststart",
         str(HERE / "og-explainer.mp4")],
        check=True,
    )
    palette = frames / "palette.png"
    subprocess.run(
        [ffmpeg, "-y", "-loglevel", "error", "-framerate", str(FPS),
         "-i", str(frames / "frame-%04d.png"),
         "-vf", "fps=10,scale=360:-1:flags=lanczos,palettegen=stats_mode=diff",
         str(palette)],
        check=True,
    )
    subprocess.run(
        [ffmpeg, "-y", "-loglevel", "error", "-framerate", str(FPS),
         "-i", str(frames / "frame-%04d.png"), "-i", str(palette),
         "-lavfi", "fps=10,scale=360:-1:flags=lanczos[x];[x][1:v]paletteuse=dither=sierra2_4a",
         "-loop", "0", str(HERE / "og-explainer.gif")],
        check=True,
    )


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--ffmpeg", default=shutil.which("ffmpeg"), help="path to ffmpeg")
    args = parser.parse_args()
    missing = [str(path) for path in [FONT_PATH, ICON_PATH, *[e[2] for e in SCENES]] if not path.exists()]
    if missing:
        print("Missing inputs:\n  " + "\n  ".join(missing), file=sys.stderr)
        return 1
    if not args.ffmpeg:
        print("ffmpeg not found; pass --ffmpeg", file=sys.stderr)
        return 2

    with tempfile.TemporaryDirectory(prefix="og-explainer-") as temp:
        frames = Path(temp)
        print(f"Rendering {FRAMES} frames at {WIDTH}x{HEIGHT} from real app captures…")
        render_frames(frames)
        print("Encoding MP4 and GIF…")
        encode(frames, args.ffmpeg)
    print(f"Wrote {HERE / 'og-explainer.mp4'}, {HERE / 'og-explainer.gif'} and the poster.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
