# OG

**Your library. Nobody else's.**

OG is a local-first Android app that replaces a file manager, gallery, music
player, video player and document reader with one private index. Notes, files,
photos, music and films stay on the phone: no account, no cloud, no telemetry.

![OG explainer motion graphic](docs/media/og-explainer.gif)

*A short motion graphic built from real app screens — [watch the MP4](docs/media/og-explainer.mp4),
see the [poster](docs/media/og-explainer-poster.png), or rebuild it with
`docs/media/make-explainer.py`.*

Current public beta: `v0.2.0-beta.2` (version `0.2.0`, versionCode 3). Settings → About shows the build channel and version.

Public beta: [download the signed APK](https://github.com/alpha-1-design/og-app/releases/latest) from this repository's Releases. Source and signed builds are now both public; verify the APK with the `.sha256` file and the signing fingerprint in [`SIGNING-FINGERPRINT.txt`](SIGNING-FINGERPRINT.txt).

## Screenshots

Captured from the real 360 × 800 phone build with a sample library; the
Android build renders the same surfaces.

| | | |
| --- | --- | --- |
| [<img src="docs/screenshots/home.png" alt="Home: sticky board, library summary, continue watching and Explore" width="240">](docs/screenshots/home.png) | [<img src="docs/screenshots/files.png" alt="Files: search, one-row filters and a uniform gallery grid" width="240">](docs/screenshots/files.png) | [<img src="docs/screenshots/music.png" alt="Music: album spotlight, search, filters and track rows" width="240">](docs/screenshots/music.png) |
| **Home** — sticky board, library at a glance, continue watching | **Files** — search, one scrollable filter row, gallery grid | **Music** — albums, lyrics, queues |
| [<img src="docs/screenshots/movies.png" alt="Movies: continue watching, posters and resume progress" width="240">](docs/screenshots/movies.png) | [<img src="docs/screenshots/notes.png" alt="Notes: search, filters and note list with excerpts" width="240">](docs/screenshots/notes.png) | |

## What's inside

- **Files** — full shared-storage access (Android "All files access", declared
  for its file-manager use), uniform gallery grid, one horizontally scrolling
  filter row, folders, duplicates, hidden files, integrity checks, archives, and
  a reversible **OG Trash** separate from deleting from the device.
- **Photos** — full-screen viewer, pinch/pan, editor, set as wallpaper, details.
- **Music** — songs, albums, artists, playlists, queue, shuffle/repeat, sleep
  timer, a five-band equalizer with presets, synced and plain lyrics (stored →
  embedded tags → `.lrc` → in-app LRCLIB search and picker), an in-app cover-art
  picker that saves the chosen cover to the track, voice notes kept out of Songs,
  lock-screen controls.
- **Movies** — posters (with an in-app poster picker), continue watching,
  series grouping, resume, playback speed, subtitles and audio track selection,
  trim, watchlist, delete from anywhere readable.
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
**release-signed APK** and a private prerelease in the repository; see
[`docs/PRIVATE_BETA.md`](docs/PRIVATE_BETA.md) for the invite-only beta flow.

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
| [`AGENTS.md`](AGENTS.md) | Working agreement, commands, and the product decisions that must not be reverted |
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | Setup, pull-request checklist, reporting bugs and feature ideas |
| [`docs/PRIVATE_BETA.md`](docs/PRIVATE_BETA.md) | Invite-only signed beta: access, install, verification and feedback |
| [`docs/TESTING.md`](docs/TESTING.md) | Unit, E2E and device checks; how to read CI results |
| [`HANDOFF.md`](HANDOFF.md) | Dated status log: what was built, what is verified, tester rounds |
| [`docs/DOCUMENTS-ROADMAP.md`](docs/DOCUMENTS-ROADMAP.md) | Reader, citations, whiteboard, integrity inspector |
| [`docs/POWER-ROADMAP.md`](docs/POWER-ROADMAP.md) | Music/Movies power features and waves |
| [`docs/PRIVACY-ROADMAP.md`](docs/PRIVACY-ROADMAP.md) | Privacy lockdown backlog |
| [`docs/media/README.md`](docs/media/README.md) | Explainer video source and how to regenerate it |
| [`SECURITY.md`](SECURITY.md) | Supported versions and private vulnerability reports |
| [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) | How we work together in issues and reviews |

Legal text (Terms and Privacy) ships inside the app at Settings → About → Legal,
readable offline with no browser.
