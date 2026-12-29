# OG

**Your library. Nobody else's.**

OG is a local-first Android app that replaces a file manager, gallery, music
player, video player and document reader with one private index. Notes, files,
photos, music and films stay on the phone: no account, no cloud, no telemetry.

![OG explainer motion graphic](docs/media/og-explainer.gif)

*A short motion graphic built from real app screens — [watch the MP4](docs/media/og-explainer.mp4),
see the [poster](docs/media/og-explainer-poster.png), or rebuild it with
`docs/media/make-explainer.py`.*

Current public beta: `v0.2.0-beta.4` (version `0.2.0`, versionCode 4). Settings → About shows the build channel and version.

Public beta: [download the signed APK](https://github.com/alpha-1-design/og-app/releases/latest) from this repository's Releases. Source and signed builds are now both public; verify the APK with the `.sha256` file and the signing fingerprint in [`SIGNING-FINGERPRINT.txt`](SIGNING-FINGERPRINT.txt).

## Screenshots

Captured from the real app at 390 × 844 with a sample library; the Android
build renders the same surfaces.

| | | |
| --- | --- | --- |
| [<img src="docs/screenshots/home.png" alt="Home: library summary, continue watching and Explore" width="240">](docs/screenshots/home.png) | [<img src="docs/screenshots/files.png" alt="Files: search, one-row filters and a uniform gallery grid" width="240">](docs/screenshots/files.png) | [<img src="docs/screenshots/music.png" alt="Music: circular artist banners, search, filters and track rows" width="240">](docs/screenshots/music.png) |
| **Home** — library at a glance, continue watching | **Files** — search, one scrollable filter row, gallery grid | **Music** — circular artists, songs, lyrics, queues |
| [<img src="docs/screenshots/artist.png" alt="Artist page: full-screen sheet with a circular portrait, Play, Shuffle and all songs by that artist" width="240">](docs/screenshots/artist.png) | [<img src="docs/screenshots/movies.png" alt="Movies: circular series banners and the movie grid" width="240">](docs/screenshots/movies.png) | [<img src="docs/screenshots/series.png" alt="Series page: full-screen sheet with a circular portrait, Play and every episode in order" width="240">](docs/screenshots/series.png) |
| **Artist** — tap a circle for every song by that artist | **Movies** — circular series, continue watching, posters | **Series** — tap a circle for every episode in order |
| [<img src="docs/screenshots/notes.png" alt="Notes: search, filters and note list with excerpts" width="240">](docs/screenshots/notes.png) | | |
| **Notes** — search, tags, pinned notes | | |

## What's inside

- **Files** — full shared-storage access (Android "All files access", declared
  for its file-manager use), uniform gallery grid, one horizontally scrolling
  filter row, folders, duplicates, hidden files, integrity checks, archives, and
  a reversible **OG Trash** separate from deleting from the device.
- **Photos** — full-screen viewer, pinch/pan, editor, set as wallpaper, details.
- **Music** — circular artist banners that open a full-screen artist page with
  every song, songs, albums, artists, playlists, queue, shuffle/repeat, sleep
  timer, a five-band equalizer with presets, synced and plain lyrics (stored →
  embedded tags → `.lrc` → in-app LRCLIB search and picker), an in-app cover-art
  picker that saves the chosen cover to the track, voice notes kept out of Songs,
  lock-screen controls.
- **Movies** — circular series banners that open a full-screen series page
  with every episode in order, posters (with an in-app poster picker), continue
  watching, series grouping, resume, playback speed, subtitles and audio track
  selection, trim, watchlist, delete from anywhere readable.
- **Notes** — markdown notes, sticky board, tags, search, reminders with native
  alarms, voice-note attachments.
- **Reader** — PDF (fits the whole page by default, width-fit on request), EPUB,
  plain text, with page-turn gestures and Back closing the reader.
- **Privacy** — passphrase lock with optional fingerprint, auto-lock that
  survives system dialogs, AES-GCM private vault, screenshot blocking, private
  lock-screen notifications, crash reporting that stays on the device.
- **Sharing in both directions** — OG appears in Android's "Open with" and share
  sheet for media, and can share files out through Android's own flow.

## Build and run

```bash
npm ci                  # install from the lockfile
npm run dev             # Vite dev server (port 3100)
npx tsc -b --noEmit     # types
npm run lint            # eslint .
npm run test:run        # vitest one-shot
npm run build           # tsc -b && vite build
npx cap sync android    # after changing native plugins
```

Android: open `android/` in Android Studio, or use the CI workflow
(`.github/workflows/build-apk.yml`), which assembles a debug APK on every push
and uploads it as a build artifact. A tagged `v*` build also produces a
**release-signed APK** and a public prerelease in the repository; see
[`docs/PUBLIC_BETA.md`](docs/PUBLIC_BETA.md) for the install and verification flow.

Stack: React 19 + TypeScript (strict) + Vite 8 + Tailwind v4 + Zustand, wrapped
by Capacitor 8; native Android pieces are plain Java plugins in
`android/app/src/main/java/com/og/library/`.

## Status and limits

- Android first. The desktop/Tauri adapter is still a stub; the web build is a
  development preview.
- OG is **not on F-Droid**, and Settings does not advertise it. Store installs are
  treated as store builds.
- Codec support follows the device. Files OG cannot decode honestly show a
  placeholder instead of a broken frame.
- Device behaviour (scanning, MediaStore deletion, alarms, biometrics) is
  verified by hand on a phone; CI only compiles the Java.

## Contributing and support

Bugs and ideas belong in the [issue tracker](https://github.com/alpha-1-design/og-app/issues) —
the bug, feature and documentation forms ask for the details that actually help.
Start with [`CONTRIBUTING.md`](CONTRIBUTING.md) before opening a pull request.
For crashes, prefer **Settings → About → Report an issue** in the app; diagnostics
stay on the device until you choose to send them. Security problems should go to
[`SECURITY.md`](SECURITY.md), not a public issue.

OG is built by [Alpha1 Studio](https://alpha1studio.vercel.app/). Other projects
include [BLACKBOX](https://github.com/alpha-1-design/BLACKBOX) (offline security
hub), [GIA](https://alpha-1-design.github.io/gia-app/) (on-device AI workspace)
and [GIA Cowork](https://gia-cowork.vercel.app) (desktop counterpart).

## Documentation

| File | What it covers |
| --- | --- |
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | Setup, pull-request checklist, reporting bugs and feature ideas |
| [`docs/PUBLIC_BETA.md`](docs/PUBLIC_BETA.md) | Public signed beta: access, install, verification and feedback |
| [`docs/FDROID.md`](docs/FDROID.md) | F-Droid readiness, Fastlane metadata and draft `fdroiddata` recipe |
| [`docs/TESTING.md`](docs/TESTING.md) | Unit, E2E and device checks; how to read CI results |
| [`docs/DOCUMENTS-ROADMAP.md`](docs/DOCUMENTS-ROADMAP.md) | Reader, citations, whiteboard, integrity inspector |
| [`docs/POWER-ROADMAP.md`](docs/POWER-ROADMAP.md) | Music/Movies power features and waves |
| [`docs/PRIVACY-ROADMAP.md`](docs/PRIVACY-ROADMAP.md) | Privacy lockdown backlog |
| [`docs/media/README.md`](docs/media/README.md) | Explainer video source and how to regenerate it |
| [`SECURITY.md`](SECURITY.md) | Supported versions and private vulnerability reports |
| [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) | How we work together in issues and reviews |

## License

OG is free software licensed under the [GNU General Public License v3.0 or later](LICENSE) (`GPL-3.0-or-later`).

Legal text (Terms and Privacy) ships inside the app at Settings → About → Legal,
readable offline with no browser.
