# OG — Issues audit

Audit date: 2026-11-18 · Baseline: `main` @ `0c694a4` (CI + Build APK green) · Target: Android, 360 dp phone, Capacitor 8

This is the full list of what is wrong, missing or unfinished in the app as it stands, written after reading the code behind every screen in your screenshots and the rest of the app. Every issue has a file and line so it can be checked. Nothing here was assumed fine.

**How to read it**

- **P0** — broken or embarrassing on first use. Blocks the "premium" claim.
- **P1** — a basic feature a media/files app is expected to have, or a real usability/performance problem.
- **P2** — polish, copy, consistency, hardening.
- **Evidence** — line numbers are against `0c694a4`.
- **Status** — all items start as **Open**; fixes are tracked at the bottom of this file as they land.

**Honest limit of this audit.** I have no Android device or SDK here. Everything below comes from reading code, running lint / type-check / unit tests / the web build, and watching CI compile the Java. Items marked *(device-verify)* are conclusions from the code that someone must confirm on a phone. That gap — nothing in this project has been run on a real device by the agent that built it — is itself the root cause of most of the P0s (see section 13).

---

## 0. Summary

| Area | P0 | P1 | P2 |
|---|---|---|---|
| 1. Player (audio + video) | 6 | 4 | 2 |
| 2. Music | 1 | 2 | 2 |
| 3. Movies / video library | 0 | 3 | 4 |
| 4. Files, photos, scanning | 5 | 4 | 3 |
| 5. Documents / PDF discovery | 2 | 1 | 1 |
| 6. Share | 2 | 1 | 0 |
| 7. Lock screen, auth, onboarding | 1 | 3 | 3 |
| 8. Home / Projects / Settings | 0 | 3 | 4 |
| 9. Search | 0 | 0 | 3 |
| 10. Notes / Vault (not exhaustively audited) | – | – | 2 |
| 11. Shell, navigation, layout | 0 | 2 | 2 |
| 12. Reliability and error handling | 0 | 2 | 3 |
| 13. Process: why these were missed | – | – | – |

**Fix order I recommend** (biggest user-visible pain first): 1.1–1.4 (one player, working buttons, music keeps playing), 4.1–4.4 (Files speed and photo grid), 7.1 (remove greeting), 6.1 (real share), 1.5–1.7 (video aspect, rotate, controls), 5.1 (document auto-discovery), 11.1 (nav bubble during playback), then the P1/P2 tail.

---

## 1. Player (audio + video) — the screen in your last screenshot

### 1.1 [P0] Two different player screens for the same playback
`usePlayerStore.play()` (`src/store/usePlayerStore.ts:160-168`) calls `mediaPlayer.open(...)`, which launches the native full-screen `NativeMediaPlayerActivity` (`NativeMediaPlayerPlugin.java` ~21-71). At the same time the React `PlayerSurface` (`src/components/player/PlayerSurface.tsx`, mounted at `src/components/Shell.tsx:210`) renders its own mini-bar and an expanded sheet for the same track. So one tap on Play yields a native screen, and when you leave it you land on a *second*, different player UI underneath. They look different, have different controls and disagree about state.
**Fix:** one owner. Either the native Activity is the only full player and the React layer is a mini-bar only, or the React sheet is the only full player and native only does audio/video rendering. Recommended: React mini-bar + React full sheet for **audio**, native Activity only for **video**.

### 1.2 [P0] Play button does nothing after the native screen is closed
The plugin tracks a single `playerActive` flag. Once the Activity closes, `dispatch()` rejects every command with "No active playback session." (`NativeMediaPlayerPlugin.java:96-104`). The React `toggle()` then reverts its optimistic state on that rejection (`usePlayerStore.ts:170-176`), and `play()` swallows the error with `.catch(() => set({ isPlaying: false }))` (`:160-168`). Result: the mini-bar / expanded-sheet play button is dead, silently. This is the "play button doesn't work" you reported.
**Fix:** commands must work when no Activity is open (they should talk to `PlaybackService` / ExoPlayer directly, not to the Activity). Surface errors instead of swallowing them.

### 1.3 [P0] Closing the player stops the music
`NativeMediaPlayerActivity.closePlayer()` (~1028) calls `PlaybackService.stop(this)` (~1045). So leaving the screen ends playback. The service is declared as a `mediaPlayback` foreground service (`AndroidManifest.xml` ~80-82) precisely so playback can continue, but the Activity kills it. `usePlayerStore.close()` (`:253-258`) only pauses. This matches "when I closed the app the music seemed to stop."
**Fix:** closing the screen must *not* stop the service for audio; only an explicit Stop (or end of queue) should. Also verify the app-backgrounded and screen-off cases on a device *(device-verify)*.

### 1.4 [P0] Mini-bar/expanded sheet auto-closes after 6 seconds of pause
`PlayerSurface.tsx:112-118`. Pausing a track to answer someone makes the player disappear. Players do not do this.
**Fix:** remove the timer.

### 1.5 [P0] Video is stretched to fill the screen (no aspect-ratio fit)
The `SurfaceView` is created `MATCH_PARENT` in both dimensions (`NativeMediaPlayerActivity.java:~524`, field at `:105`, `setVideoSurfaceView` at `:138` and `:1082`). There is no resize mode and `media3-ui` is not a dependency, so nothing letterboxes. Any video whose ratio differs from the screen is distorted. This is the first screenshot.
**Fix:** size the surface from `VideoSize` (fit / fill / zoom), add an aspect toggle.

### 1.6 [P0] No orientation handling, no rotate/fullscreen control
`AndroidManifest.xml:20-25`: the Activity has `configChanges` and `supportsPictureInPicture` but no orientation policy, and the UI has no rotate or fullscreen button. Rotation is left entirely to the OS auto-rotate setting; the stretched surface (1.5) makes landscape look wrong, and nothing auto-switches to landscape for wide video. *(device-verify)* This is your "does Movies support landscape?" question: not properly.
**Fix:** auto-landscape for video wider than tall, a rotate button, a rotation lock, a portrait-friendly layout for audio.

### 1.7 [P1] Basic video controls that are missing
What exists in the native UI: play/pause, ±10 s skip buttons (`:682-684`), seek bar, double-tap seek and brightness/volume swipes (`:826-882`), PiP button (`:~545`), tap to hide/show bars (added in `0c694a4`).
What does **not** exist, though the plumbing is there in some cases:
- **Playback speed** — `setSpeed` exists in the plugin and store but no speed control is in the native screen (grep for `speed` in the Activity returns nothing).
- **Audio track / subtitle picker** — `describeTracks`/`selectTrack` exist (`:904-956`) but are not wired to any UI, and there is no subtitle renderer (no `SubtitleView`; `media3-ui` absent), so even embedded subtitles will not show.
- **Aspect mode** (fit / fill / zoom), **rotate**, **screen lock**, **sleep timer**, **loop / shuffle**, **"resume from" prompt**.
- **Next / previous** — they exist only as notification actions (`PlaybackService.java:414, 420`); the player screen itself has only ±10 s skip buttons.
- No audio-only behaviour: music gets the same video-oriented screen.

### 1.8 [P1] Native screen is used for audio as well
A track gets a `SurfaceView`-based video player with a scrim and ±10 s buttons (the last screenshot). There is no album-art-centred layout, no queue view, no next/previous, no shuffle/repeat. For audio this is the wrong screen entirely.

### 1.9 [P1] Player state can desync
`syncPosition`/`syncState` (`usePlayerStore.ts:260-289`) poll the native side; when no Activity exists they fail silently (same root as 1.2). Progress saved to the library may then be stale.

### 1.10 [P1] No audio focus / headset / notification controls verified
`MediaSessionHolder` and `MediaPlaybackEventHub` exist, but I could not verify lock-screen/notification controls, audio focus loss (calls), or Bluetooth buttons without a device *(device-verify)*.

### 1.11 [P2] Native bars hide only for video
`0c694a4` added tap-to-hide bars for video, bars stay for audio. Fine — but with 1.1 resolved the audio screen should be React anyway.

### 1.12 [P2] Player copy and icon labels
Check all native strings (Java) for jargon; several are developer-style. Review once the screens are consolidated.

---

## 2. Music

### 2.1 [P0] Play buttons look like they work but lead into 1.1 / 1.2
Every Play entry point goes through `ModuleView.tsx:70` → `usePlayerStore.play(...)`: `MusicModule.tsx` lines 224, 234, 381, 407, 458, and the detail sheet at 476 (`MediaItemDetail`). Fix 1.1–1.3 and these all come right. Until then the first tap opens a native screen and later taps do nothing.

### 2.2 [P1] No real music player experience
No now-playing screen with large artwork, no queue, no shuffle/repeat, no sleep timer, no "play next", no playlists beyond "organizations". Tapping an album/artist should queue the right set. *(Check `MusicModule` queue construction on device.)*

### 2.3 [P1] Artwork may not show
Your first message said banners/artwork don't show. `MediaArtwork` (`src/modules/media/MediaArtwork.tsx`) has `square | poster | tile` shapes; `tile` is a fixed `h-32 w-full`, which crops badly in wide containers. Whether embedded album art is actually extracted by the scanner is *(device-verify)*.

### 2.4 [P2] "Track" / "Film" labels
`MediaItemDetail.tsx:84` labels every video "Film" even for phone recordings and clips; use "Video".

### 2.5 [P2] Detail sheet close button scrolls away
`MediaItemDetail.tsx:82-94` puts the close "X" inside the scrolling body. On a long detail view it scrolls out of reach. Android Back still works (`useBackClose`), but a sticky header is better.

---

## 3. Movies / video library

### 3.1 [P1] Header is heavy
`MoviesModule.tsx:242-346` stacks search, sort, a status chip row (5 chips), a "Series" chip, a genre chip row (one chip per genre, wrapping), and the organisation bar — all 44 px high. On a 360 dp phone this can eat a third of the screen before any poster. Make the filter rows horizontally scrollable single lines, or move filters into a sheet.

### 3.2 [P1] Two competing tap targets per poster
Tapping the poster opens Details; a tiny Play icon in the caption plays (`:121-129`); a bookmark overlay sits on the poster (`:97-111`). The primary action (play) is the least discoverable. Make tap = play/resume, long-press or a "⋯" = details.

### 3.3 [P1] No landscape-aware layout
See 1.6. The library grid itself (`:62`, `grid-cols-2 sm:grid-cols-4 lg:grid-cols-6`) is fine in landscape; the player is the problem.

### 3.4 [P2] Developer-speak copy
- `MediaItemDetail.tsx:164-167`: "Playback is unavailable until a player is connected."
- `MoviesModule.tsx:387`: "Found {n} device files." / `:382` "Scanning device files…"
- `:368` format hint chips (MP4 / MKV / WEBM / AVI) on the empty state.

### 3.5 [P2] Empty state still centres a manual "Scan device" button
Redundant once discovery is automatic (see 4.1); the empty state should say "Looking for videos on your phone…" and offer a permission explanation if access was denied.

### 3.6 [P2] Featured card reuses poster art as a background
`:406-410` stretches a portrait poster into a wide banner; it will look cropped/blurry. Use a backdrop/frame or a plain gradient.

### 3.7 [P2] "Series" grouping is behind a chip that is off by default
Episodes are hidden until the user finds the chip. Group by default when episodes are detected.

---

## 4. Files, photos, scanning — "anytime I go to Files it gets slow"

### 4.1 [P0] Files rescans the whole device every time the screen mounts
`FilesModule.tsx:292-294`: `useEffect(() => { void scanDevice(); }, [scanDevice])`. On top of that `autoDiscoverLibrary()` runs after every unlock (`App.tsx:50-55`, 5-minute throttle in `services/deviceLibrary.ts`). Upstream added a shared in-flight promise (`scanInFlight`), which stops *concurrent* scans but not repeated ones. The user pays the scan cost on every visit.
**Fix:** scan once per session on unlock (background), show cached results instantly, rescan only on pull-to-refresh or a MediaStore change signal.

### 4.2 [P0] Every photo is SHA-256-hashed on every scan
`DeviceScannerPlugin.java:615` — `metadata.put("sha256", sha256(itemUri))` for each image, and again for documents at `:741`; `sha256()` (`:810`) reads the *entire file*. For a gallery of thousands of photos this reads gigabytes per scan. It exists only to power "duplicates" and "integrity" features nobody asked for in a photo grid.
**Fix:** drop the hash from the scan; compute lazily (only when the user opens Duplicates), and cache by `(uri, size, modified)`.

### 4.3 [P0] The whole library is re-upserted after each scan
`deviceLibrary.ts` saves everything in chunks of `SAVE_CHUNK = 400` each time, even if nothing changed. **Fix:** diff by id + modified/size; write only changes.

### 4.4 [P0] Photos are shown as giant single-column cards
`FilesModule.tsx:~740`: `grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 sm:grid-cols-3 xl:grid-cols-4`. On a 360 dp phone that is **one** full-width card per photo, each with padding and metadata, plus `MediaArtwork` `tile` = `h-32 w-full`. This is your "so cramped" screenshot. A gallery should be a 3–4 column edge-to-edge grid with 2 px gaps and square thumbnails. No list virtualisation either, so thousands of cards are in the DOM.
**Fix:** photo mode = 3-column square grid, tight gaps, windowed rendering; documents keep a list.

### 4.5 [P0] Photo detail panel: you can look at details and do nothing else
`FilesModule.tsx:301-480`: a placeholder icon box where the image should be (`:317`), a raw `Location` row exposing a `content://` URI (`:465-466`), and integrity/entropy jargon. There is **no** full-size image viewer, no zoom/swipe, no share, no "open with", no delete, no "set as", no rename.
**Fix:** a real viewer (pinch-zoom, swipe between photos), Share, Open with, Delete (with confirm), Info.

### 4.6 [P1] Header takes too much of the screen
`FilesModule.tsx:497-584`: large title block, filter controls and stats before the first thumbnail on a phone. Collapse on scroll / one compact row.

### 4.7 [P1] No sort/group-by-date for photos
Photos should group by day/month with sticky headers. Currently a flat list.

### 4.8 [P1] "Duplicates", "integrity", "entropy" features expose engineering concepts
They are not a photo-app mental model and drive 4.2. Hide behind an Advanced section or remove.

### 4.9 [P1] Permission state not communicated
If media access is denied the screen shows "No device files found" (`:623-626`) — indistinguishable from an empty phone. Show "Allow photo access" with a button that opens settings.

### 4.10 [P2] Copy
"No device files found" (`:623-626`) and the empty documents copy (`~716`) read as developer output.

### 4.11 [P2] No selection mode
No long-press multi-select (share, delete, move).

### 4.12 [P2] Thumbnails
Scrolling performance of full-resolution decoding vs thumbnails is *(device-verify)*; use `MediaStore` thumbnails / `loading="lazy"` and `decoding="async"`.

---

## 5. Documents / PDF discovery — "it should auto-discover"

### 5.1 [P0] Documents are only found through user-granted folders (SAF), never automatically
`DeviceScannerPlugin.scanDocuments` (`:296`) / `scanGrantedDocuments` (`:633`) only see trees the user explicitly picked with the system folder picker (`addDocumentFolder` in `deviceLibrary.ts`). On Android 11+ the picker will not even grant the Downloads root or other sensitive roots. That is why you see an "Add folder / Allow this folder" screen instead of your PDFs. Auto-discovery needs `MANAGE_EXTERNAL_STORAGE` (the one-time "All files access" grant) plus a `MediaStore.Files` query — neither exists on `main` (`AndroidManifest.xml:97-120` has no `MANAGE_EXTERNAL_STORAGE`). A working implementation exists on my local branch `wip/pre-pull-2026-11-17` and has to be ported onto current `main`.
**Fix:** request All-files access once (explain why), query `MediaStore.Files` for pdf/doc/docx/xls/xlsx/ppt/pptx/txt/epub/odt, fall back to folder-picker only if refused.

### 5.2 [P0] The "Add folder / Allow a folder" screen is a dead-end for a normal user
The screen you screenshotted exposes a system concept (SAF tree URIs) and is cramped because headers stack above it. Once 5.1 works this should be a small "Add another location" link, not the primary state.

### 5.3 [P1] Only PDFs open in the in-app reader
`FilesModule.tsx:~750` opens the reader for PDFs; other document types have no viewer or "open with". Add "Open with…" through a FileProvider intent.

### 5.4 [P2] Empty documents copy
`FilesModule.tsx:~716` — rewrite once 5.1 lands.

---

## 6. Share

### 6.1 [P0] "Share" copies a file path instead of opening the Android share sheet
`src/services/share.ts:72-74` and `:94-100` call `navigator.share`, which Android's WebView does not implement; the code falls through to `copyDraft` (clipboard). So every "Share with apps / Share the file" button copies text or a path (`ShareSheet.tsx`). No `@capacitor/share` in `package.json` (only android, cli, core, filesystem, local-notifications).
**Fix:** native `Intent.ACTION_SEND` (via `@capacitor/share` or a tiny plugin) with `FileProvider` URIs (the provider is already declared at `AndroidManifest.xml:85`), `FLAG_GRANT_READ_URI_PERMISSION`, correct MIME.

### 6.2 [P0] Only one entry point exists
The only Share button in the app is in `MediaItemDetail.tsx:155-162` (music/video details). Photos, documents, notes have no Share at all. Add it to the photo viewer, document rows/reader, note menu, and multi-select.

### 6.3 [P1] Share sheet wording
"Copy text", "Share the file" and "Share with apps" are three buttons that mostly do the same thing today. After 6.1, collapse to the system sheet plus "Copy link/text" only for notes.

---

## 7. Lock screen, auth, onboarding

### 7.1 [P0] The "Good afternoon, welcome back" card is still on the lock screen
You said you don't want it. `LockScreen.tsx:5` imports `WelcomeBack` and `:107` renders it for every returning user; `WelcomeBack.tsx` builds `"{getGreeting}, welcome back, {name}."` with a dismiss "X" and an auto-dismiss timer. The latest upstream commit (`0c694a4`) *refined* it (bolder) rather than removing it. The comment at `LockScreen.tsx:104-106` even argues for keeping it. **Fix:** delete the render, the import, and the now-dead `welcomeBackState` service if nothing else uses it (`App.tsx:11,47` calls `markLaunched`).

### 7.2 [P1] Biometrics are off unless you opt in, and the gate is weak
`useAuthStore.ts:40-140`: `setCredentials` sets `biometricEnabled: false`; biometric unlock then leaves `sessionKey = null` so the vault still asks for the passphrase. `BiometricPlugin.java` (115 lines) uses `BiometricPrompt` with `BIOMETRIC_WEAK` as a UI gate only, with no Keystore binding. Your original report was "biometrics don't trigger": they trigger only if you enabled them during onboarding (`Onboarding.tsx:39-49, 170-200`) or in Settings; an existing install that skipped it never auto-prompts. *(device-verify)*
**Fix:** surface the toggle prominently, auto-prompt when enabled, bind the key to a Keystore key requiring user auth if "unlock with biometrics" is meant to replace the passphrase.

### 7.3 [P1] Onboarding does not ask for the one permission the app needs most
`Onboarding.tsx` has welcome → passphrase → biometrics. Media/file access is first requested implicitly by a scan (no JS-side permission request exists outside notifications, `src/platform/capacitor/notifications.ts:136-139`). First run therefore opens onto empty tabs until something triggers a prompt. Add a "Let OG find your music, videos, photos and documents" step.

### 7.4 [P1] Onboarding sequence `setCredentials` → `setBiometricEnabled`
`Onboarding.tsx:43-44`: `setCredentials` flips the app to unlocked, which unmounts `Onboarding` while `setBiometricEnabled(true)` is still pending. It probably completes, but errors from the biometric prompt are not shown to the user. *(device-verify)*

### 7.5 [P2] No passphrase guidance
Only minimum length; no strength hint, no show/hide in onboarding (the lock screen has one).

### 7.6 [P2] Marketing copy on the first screen
"Made to feel calm. A quiet, considered home for your library." (`Onboarding.tsx:11`) is filler. Replace with something concrete or remove.

### 7.7 [P2] Lock error copy
"Biometric unlock did not complete. Use your passphrase." — fine, but there is no distinction between cancel, lockout and hardware error.

---

## 8. Home / Projects / Settings

### 8.1 [P1] Home cards only navigate; "Continue" does not continue
`HomeModule.tsx:247, 281, 388`. A "resume watching/listening" card should start playback from the saved position; it only switches tabs.

### 8.2 [P1] Projects is a read-only report about a feature that does not exist
`ProjectsModule.tsx` renders a report with hard-coded `{ hidden: [], inaccessible: [] }`, and the copy at `:96` tells the user to tag things in Files — there is no tagging UI in Files. Either build tagging/organising or remove the tab.

### 8.3 [P1] Settings: export via anchor download
`SettingsModule.tsx:~84-93` triggers a blob `<a download>` click, which Android's WebView does not turn into a saved file *(device-verify)*. Use Filesystem write + share.

### 8.4 [P2] Errors swallowed in Settings
`SettingsModule.tsx:129, 182, 193` catch and discard failures, so the user sees nothing on error.

### 8.5 [P2] "Device audit" and storage jargon
`SettingsModule.tsx` / `StorageSection.tsx` use terms like audit/entropy/integrity that mean nothing to users.

### 8.6 [P2] No "About / version / licences / privacy" section verified

### 8.7 [P2] Theme / accent controls — not re-verified in this pass.

---

## 9. Search

### 9.1 [P2] The field auto-focuses and opens the keyboard on arrival
`SearchModule.tsx:98` — `autoFocus` pops the keyboard whenever the tab is opened; combined with the bottom nav it jumps the layout. Focus on tap.

### 9.2 [P2] Searches titles/tags/kinds only; no document or note body text, no thumbnails
Result rows are icon + title only (`:58-83`), so a photo search returns text rows.

### 9.3 [P2] "Recently added" is ordered by `modifiedAt`
`:53` sorts by `modifiedAt` under a heading that says "Recently added"; use `createdAt`.

---

## 10. Notes / Vault — read less deeply, flagged for a device pass

### 10.1 [P2] I did not complete line-by-line audits of `NotesModule` (651 lines), `NoteEditor`, `WhiteboardCanvas`, `CaptureSheet`, `OnScreenKeyboard`, `SlashMenu`, the Vault, and `DocumentReader`.
Treat them as unaudited, not clean. They need an on-device pass for keyboard overlap, safe areas, and the custom on-screen keyboard.

### 10.2 [P2] Custom `OnScreenKeyboard` alongside the system keyboard
Two input methods in one app is a classic source of focus/overlap bugs *(device-verify)*.

---

## 11. Shell, navigation, layout

### 11.1 [P1] The bottom nav never gets out of the way of playback
You asked for the nav to hide or turn into a small floating bubble while music/video plays and to come back on tap. `Shell.tsx:105` only hides it for `hasFullscreenOverlay`. Prototype exists on `wip/pre-pull-2026-11-17`.

### 11.2 [P1] Content padding for the nav + mini-bar is hard-coded
Modules use `pb-[calc(var(--space-16)+var(--space-10)+var(--safe-area-bottom))]` (`MoviesModule.tsx:348`, `SearchModule.tsx:113`). When the mini-bar is present the last row can sit behind it. Drive the padding from one shell variable.

### 11.3 [P2] Edge-to-edge and safe areas *(device-verify)*
`68ab323` made the window edge-to-edge; correctness on gesture-nav vs 3-button-nav phones is unverified.

### 11.4 [P2] Back handling consistency
`useBackClose` exists for sheets; the player activity, reader and nested panels should be checked.

---

## 12. Reliability and error handling

### 12.1 [P1] Errors are swallowed in dozens of places
`catch(() => undefined)` / empty catches appear in at least 53 places by the narrowest pattern (about 90 in a broader grep), e.g. `App.tsx:29, 35, 40, 55`. A failed scan, permission denial, share or playback command produces no message. Replace with a small `reportError()` that logs and shows a toast.

### 12.2 [P1] No in-app diagnostics
When something fails on a phone you cannot see why. A "Report a problem / copy logs" entry would have saved hours here.

### 12.3 [P2] Stub platform adapters throw "not implemented"
`src/platform/capacitor/filesystem.ts:13-31` and `src/platform/tauri/*` throw at call time. Confirm nothing in the Android path calls them.

### 12.4 [P2] Tests are green but cover logic, not layout
251 unit tests pass and `ci/e2e-*.py` browser scripts exist; none run on Android, so none would catch a stretched video, a one-column photo grid, a dead button after Activity close, or a greeting card the user asked to be removed. See 13.

### 12.5 [P2] No Android instrumentation or screenshot tests in CI
`ci.yml` and `build-apk.yml` compile and package only.

---

## 13. Process — why a whole class of problems slipped through

1. **No device run, ever.** Layout, native player, permissions, background playback and biometrics were never exercised on a phone or emulator. Unit tests in jsdom cannot see any of them.
2. **"Done" was judged by green CI.** CI proves the Java *compiles*, not that it behaves.
3. **Two overlapping owners of playback.** A native Activity and a React surface were both built to show a player; nobody owned the combined flow, so the transition between them (1.1–1.3) was never tested.
4. **Features built for the engineer, not the user.** SHA-256 integrity, entropy, duplicate hashing, SAF tree URIs and "Device audit" are visible in the UI and cost real performance.
5. **Explicit user instructions got reinterpreted.** The welcome-back card was refined instead of removed (7.1).

### Review of the last three upstream commits

| Commit | What it did | What it did not do |
|---|---|---|
| `c0d94f1` "harden OG and prepare 0.2.0" | A very large drop: `PlaybackService` (509 lines, background audio, notification actions), PiP, a JS share layer, About + updater, sticky notes, welcome-back card, vault encryption, unlock throttling, player polish, and seven Python browser E2E scripts (`ci/e2e-*.py`) | It *claimed* background audio and sharing, but the Activity still stops the service on close (1.3) and share is clipboard-only on Android (6.1). The E2E scripts drive the web build; none run on Android, and `.github/workflows` does not invoke them |
| `6e32bb2` "repair playback service compile errors" | Made `PlaybackService` compile so the APK builds | Did not fix lifecycle: Activity still stops the service (1.3) |
| `0c694a4` "settle Files scan, tame video chrome, refine lock greeting" | Shared in-flight scan promise; tap-to-hide bars for video; two-line title and darker scrim; greeting restyled | Still rescans on every Files mount (4.1); still hashes every photo (4.2); no aspect-fit/rotate/speed/tracks (1.5–1.7); greeting still there (7.1) |

---

## Status log

| ID | Status | Commit |
|---|---|---|
| (all above) | Open | — |

*Updated as fixes land; every entry above stays as the record of what was found.*
