# Media

Assets for the README and the app icon. The generated icon files under
`public/` and `src/assets/` ship with the app; the rest is documentation only.

| File | What it is |
| --- | --- |
| `og-explainer.mp4` | 12 s explainer, 900 × 1200, 24 fps, H.264 |
| `og-explainer.gif` | 360 × 480, 10 fps loop used in the README |
| `og-explainer-poster.png` | End card, usable as a still |
| `make-explainer.py` | The renderer: Pillow composites the captures, ffmpeg encodes |
| `og-icon.png` | Approved v4 glass-green crystal OG artwork (1024 × 1024) |
| `make-icon-assets.py` | Derives the Android launcher icons, favicon and in-app mark |
| `stills/` | Real app captures used by the explainer (welcome, passphrase, lock, player) |
| `InterVar.ttf` | Variable font used for captions |

The motion graphic is **built from real app screens**, not a stylised mock-up.
The phone frames are screenshots of the shipped UI, captured at the Tecno
Spark 30C's 360 × 800 aspect ratio. Only the backdrop, shadow and captions
are drawn.

## Regenerate

Build the app first, then capture fresh screens and render the clip:

```bash
npm run build
py -3.12 ci/capture-docs.py
py -3.12 docs/media/make-icon-assets.py
py -3.12 docs/media/make-explainer.py --ffmpeg /path/to/ffmpeg
```

`ffmpeg` on `PATH` also works. Rendering takes about a minute.

## Screenshots

`docs/screenshots/*.png` are 720 × 1600 (360 × 800 at 2×) captures of the
real browser build with a 27-item sample library. `ci/capture-docs.py` seeds
the library and writes both the screenshots and `stills/`, so the images can
be reproduced without a device.

## Licensing

`InterVar.ttf` is Inter by Rasmus Andersson, released under the SIL Open Font
License 1.1 — see <https://github.com/rsms/inter/blob/master/LICENSE.txt>. The
generated video, GIF, poster, icon assets and screenshots are part of this
repository.
