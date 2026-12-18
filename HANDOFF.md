# OG Handoff

Last updated: 2026-11-22

Status: Android-first app in progress. Full validation re-run 2026-11-22: types, lint and `npm run build` green; 451/451 tests pass across 78 files. Vault items are encrypted at rest; the document reader (pdfjs) is code-split out of the main chunk.

**Read `AGENTS.md` before changing UI or native behaviour.** It lists the product decisions that must not be reverted (filter row, scroll rail, voice-note separation, reader defaults, no F-Droid layer yet, lyrics safety).

Project: `/workspaces/og-app` · React 19 + TypeScript strict + Vite 8 + Tailwind v4 + Zustand.
Plan of record: `../gia-app/docs/research/09-implementation-plan.md`.
Priority: finish and validate the Android/mobile experience before starting desktop/Tauri work.

## Commands

```bash
cd /workspaces/og-app
npm run dev       # Vite :3100
npm run test:run  # Vitest one-shot
npm run lint      # ESLint
npm run build     # TypeScript build + Vite
npx cap sync android
```

## Working agreements

- Read `~/.hermes/skills/software-development/lean-code-standard/SKILL.md`.
- Keep changes focused, strictly typed, and local-first. Avoid new dependencies without approval.
- Never commit unless explicitly asked.
- Do not claim unrestricted Android storage access or universal media-codec support.

## Frozen contracts

- `src/types/OgItem.ts` — shared item model consumed by the app surfaces.
- `src/platform/index.ts` — platform API interfaces.
- `src/store/useAuthStore.ts` (`getSessionKey`) and `src/store/useVaultStore.ts` (`getVaultKey`).
- `src/config/appModules.tsx` and `src/config/appConfig.ts`.

## Implemented surfaces and services

- **Navigation and Home:** five primary destinations—Home, Notes, Files, Music, Movies. Home summarizes notes, music, movies, photos, and documents; Search is reached from Home, and Settings/profile are reached from the profile entry.
- **Profile and appearance:** locally persisted display name, eight built-in avatars, and Light/Dark/OLED appearance options. Profile and theme editing are available from Settings/profile.
- **Notes:** local Markdown notes, tags, pinning, search, capture sheet, editor shortcuts, preview, and focus modes. Markdown task checkboxes work; scheduled reminders and alarms do not yet exist. Six per-note background presets (plain/paper/ink/dusk/forest/ember) stored in `metadata.background`, picker in the editor header (`modules/notes/noteThemes.ts`).
- **Sharing:** `services/share.ts` — Web Share API first, clipboard fallback, abort-aware; wired into the note editor menu ("Share note") and the media detail dialog ("Share").
- **Library and search:** shared `OgItem` library, local indexing/search, filters, and media organization persisted through the database API.
- **Music and Movies:** artwork-forward surfaces, user-defined local spaces/collections/categories, item details, and playback progress/resume.
- **Android media playback:** native Media3 player for readable `content://` URIs. Supported formats depend on the Android device's decoders; unsupported formats produce an error rather than a promise of universal playback.
- **Android discovery:** native `DeviceScanner` uses MediaStore for device media and Storage Access Framework (SAF) for folders the user grants. Generic/missing MIME types have extension fallbacks for common audio/video containers; unknown files remain Documents. Documents also merge in whatever MediaStore's Files collection exposes without a grant (the app's own files, everything visible on older devices); other apps' non-media files stay invisible on Android 11+ until their folder is granted once — Android has no document equivalent of `READ_MEDIA_*`, and `MANAGE_EXTERNAL_STORAGE` stays out of scope. The SAF picker opens in Download via `EXTRA_INITIAL_URI`.
- **Hidden files and duplicates:** accessible granted folders can surface dotfiles and `.nomedia` directories. Exact duplicate-photo review groups only matching full SHA-256 hashes, excludes vault items, and includes hidden photos only after opt-in. The user selects removals and keeps at least one photo in each group. Android system confirmation is limited to MediaStore photos on Android 11+; SAF items are not eligible for this delete flow.
- **Storage limits:** discovery is limited by Android permissions, MediaStore visibility, and user-granted SAF folders. It cannot discover every inaccessible or restricted file on the device. Do not request `MANAGE_EXTERNAL_STORAGE` as a shortcut.
- **Local persistence:** the Capacitor database adapter currently delegates to the IndexedDB implementation; do not describe it as a native Room database.
- **Auth and vault:** password-based lock, in-memory session keys, auto-lock, AES-GCM vault service, and a Vault surface (`modules/vault/VaultModule.tsx` — setup/unlock/lock, move items in/out, contents hidden from every other surface including Notes). Entry point: Settings → Privacy → Private vault. Vault item bodies/blobs are encrypted at rest: body plus inline blob/base64 data are sealed as one AES-GCM payload under `metadata.encrypted` (`src/services/libraryStorage.ts`, covered by `src/services/__tests__/vaultEncryption.test.ts`); legacy plaintext items are re-sealed the next time the vault unlocks. The app lock itself can be turned off in Settings → Security ("Require passphrase to open OG"; disabling verifies the current passphrase first, the vault passphrase is unaffected), and auto-lock never fires during a trusted system round-trip — folder picker, Android delete confirmation, biometric prompt — because those are wrapped in `beginSystemTrip()` (`services/auth/autoLock.ts`); trips expire after 10 minutes so a dropped callback cannot disable locking for the session.
- **Issue reports (tester support):** Settings → About → "Report an issue" builds a diagnostics file and opens the user's email app addressed to `alphariansamuel@gmail.com` with it attached. Contents: app version/versionCode/installer, device manufacturer/model/Android version (native `DiagnosticsPlugin.getDeviceInfo`), library item counts per kind and vault enabled-flag (counts only — titles, paths, contents and passphrases are never included), the JS crash log, and native (Java) crash files. Crashes are captured by `src/services/crashCapture.ts` (installed in `main.tsx`: window `error` + `unhandledrejection`, localStorage ring buffer `og.crash.log`, max 12 entries, trimmed messages/stacks) and a React `ErrorBoundary` wrapping App's renders. Native crashes are captured by `NativeCrashHandler.java`, installed first thing in `MainActivity.onCreate`: `Thread.setDefaultUncaughtExceptionHandler` chains to the previous handler, writes `native-crash-<stamp>.txt` into `filesDir/crash-reports/` (max 5 files, 12k chars each), then normal crash handling proceeds. Native `DiagnosticsPlugin.composeReportEmail` writes the report to `cacheDir/reports/`, shares it through the existing FileProvider cache path (`ACTION_SEND` chooser, `EXTRA_EMAIL`/`EXTRA_STREAM`, URI grants set on both the inner intent and the chooser), and resolves once the chooser starts; `readNativeCrashes`/`clearNativeCrashes` read and prune those files (API-26-safe stream reading, no `java.nio.file`). After a report opens successfully, `sendIssueReport` clears both the JS crash log and the native crash files so the next report only holds fresh errors; the UI says so. Web fallback downloads the file and opens a `mailto:` link. Report building: `src/services/diagnostics.ts` (`buildIssueReport`/`sendIssueReport`); tests in `src/services/__tests__/crashCapture.test.ts` and `diagnostics.test.ts`.

## Validation status (2026-11-22)

- **Tester round (2026-11-22, device screenshots):** (1) **Lyrics showed CJK soup instead of words.** Root cause was decoding, not the song: an ID3 frame whose payload is UTF-8 while the frame header claims UTF-16, or GBK text under the Latin-1 flag, was decoded by the declared charset. `EmbeddedLyrics.decodeText` now runs a strict UTF-8 pass (no NULs, real multi-byte sequences, `CodingErrorAction.REPORT`) before the UTF-16 guess, and tries GBK for encoding-0 frames with Han characters. On the JS side `looksLikeScrambledLyrics` (`services/lyrics.ts`) rejects Han-only text with no everyday characters, mixed multi-script payloads and box-drawing, so `usableLyricsText` refuses soup from any source and `resolveLyrics` falls through to the next one instead of persisting it. Tests: CJK mojibake rejected, real Chinese/Japanese kept, mixed-script soup rejected. Java is CI-compile-verified only. (2) **Files filter chips wrapped onto three rows**, pushing the grid down; restored the single horizontally scrollable row (`max-h-16`, `overflow-x-auto`, `flex w-max`) and documented it as a protected decision. (3) **Removed the unimplemented F-Droid layer from Settings**: no listing link, no F-Droid channel label or destination; store installs are still never offered a GitHub APK over themselves. README, Legal text and the settings E2E check updated to match. (4) **Overlay scroll rail** (`components/ScrollRail.tsx`): native scrollbars are hidden app-wide, so Files/Music/Movies now get a draggable thumb, tap-to-jump track, auto-hide and keyboard/accessibility support (`role="scrollbar"`), re-measured on scroll, resize and DOM changes. (5) **“This file cannot be deleted from OG” (Documents filter).** The native bridge only accepted OG's own FileProvider URIs and SAF document URIs, so a scanned WhatsApp/Downloads backup that arrived as a media-row or foreign-provider URI was refused with a message that blamed another app. `deleteFile` now resolves the real file from any shape (own FileProvider, `file://`, SAF document id `primary:`/`home:`/`raw:`, MediaStore `_data`), deletes by path, and only falls back to the provider's own delete; when Android blocks it the message now names All files access instead of pretending the file belongs to someone else. The JS gate accepts any `content://`/`file://` URI, and only gallery (`images|video|audio`) rows use the system media confirmation — documents in `MediaStore.Files` no longer hit the media-only path. Java is CI-compile-verified only. (6) **Crash screen and big-list cost:** `ErrorBoundary` now shows the error message, expands the stack, offers Try again and Copy details, so a device-only crash can be read without emailing a report. `MediaArtwork` keeps a bounded 160-entry LRU artwork cache (a 1,966-file grid was pinning every decoded preview), and Files grid cells use `content-visibility: auto`. (7) **Documentation:** `AGENTS.md` added as the agent-facing contract. The 6:19 PM React crash screen could not be diagnosed without its log — crash details are captured on the device and reachable from Settings → About → Report an issue.

- **Tester-reported fixes (2026-11-20):** (1) Deleting a photo never reached OG Trash — the photo viewer, detail panel and actions sheet ran the Android-confirmed hard delete (`requestMediaDelete` + `removeItem`) while the reversible `moveToOgTrash` dialog existed but was only wired for non-device files. Now "Move to OG Trash" is the primary action everywhere (PhotoViewer gained an `onMoveToTrash` prop + dialog), and "Delete <kind> from device" is a separate, clearly labeled destructive option (device files land in Android's own trash, restorable there — OG Trash only holds originals OG still has). (2) Music list timelines showed 0:00 for tracks whose `metadata.duration` the scanner could not measure (a 0 column is skipped in `DeviceScannerPlugin`) and nothing healed it. `usePlayerStore.syncPosition` now backfills `metadata.duration` (seconds) from the engine once per track, and `deviceLibrary.saveItems` carries a known duration forward across rescans like it already did for artwork. (3) The playback notification had no artwork because `PlaybackService.buildNotification` never set a large icon and `parseQueue` ignored artwork: queue entries now carry the scanner's `metadata.artwork` data URL (`PlayerEntry.artwork` → `mediaPlayer` JSON), and the service decodes it into `MediaMetadata.setArtworkData` + `setLargeIcon`. Java side DEVICE-UNVERIFIED (CI compiles).
- `npm run lint` — clean.
- `npm run test:run` — 387/387 tests across 68 files.
- **Open-With viewer + rare formats (2026-11-20):** (1) **OG is now an "Open with" target**: the manifest claims ACTION_VIEW (DEFAULT + BROWSABLE) and ACTION_SEND for image/*, video/*, audio/* plus explicit application/x-matroska (some file managers tag .mkv that way). New native `IntentRouterPlugin` (registered in MainActivity) reports the launching intent — VIEW data or SEND EXTRA_STREAM, mime via intent type then ContentResolver, display name via OpenableColumns — as `getIncomingMedia()` and as an `incomingMedia` listener on `onNewIntent` (singleTask warm starts). JS bridge `platform/capacitor/intentRouter.ts` normalizes payloads and only accepts routable mimes (`kindForMime`), so OG never promises a viewer it lacks; `components/IncomingMedia.tsx` (mounted next to `<Shell />` in App) routes images to the existing full-screen PhotoViewer and video/audio to `usePlayerStore.play` via a stand-in item (`incomingItem`, id `incoming-<uri>`). On device: "Open with OG" on a photo opens OG's viewer; a shared video from a messenger starts OG's player. (2) **Rare-format registry** in `deviceScanner.ts`: `inferGenericMediaKind` → `inferGenericMedia` returning `{ kind, mime }` — new IMAGE_EXTENSIONS (heic/heif/avif/tif/tiff/bmp/dng/jxl/ico/pnm/ppm + camera RAW arw/cr2/nef/orf/raf/rw2), extended video (wmv/flv/ogv/ts/m2ts/mts/3g2/divx/f4v/asf) and audio (wma/ape/mka/ac3/dts/caf/dsf/wv/amr/au/m4b) sets, plus `mediaMimeByExtension` honest mime names so `classifyUnknownItems` now also fixes the mime (generic → registry type) instead of leaving octet-stream. Native `getThumbnail` treats the generic mime set (octet-stream/binary/*) like empty: ContentResolver.getType, then a `MimeTypeMap` extension sniff from the URI's last path segment, so rare-but-decodable files (HEIC API 28+, BMP, matroska frames, WMV where codecs exist) get previews; formats Android cannot decode (TIFF/RAW/JXL) honestly keep the placeholder. (3) **Files became a real viewer**: tapping a video or audio row plays it via the player (previously only the details sheet opened); PDFs and photos keep their existing openers. Tests: intentRouter/IncomingMedia routing (5), rare-format classification (6), FilesModule tap-to-play (1) — total 387. Java side DEVICE-UNVERIFIED (CI compiles).
- **Tester round 3 (2026-11-20, 6 device screenshots): "previews don't display outside the sections that already have artwork, and the photo editors are blank."** Five real bugs found and fixed. (1) **Files details panel** rendered its preview ONLY for images — videos/audio/PDF always got the static icon box (the light box with the clapperboard in the screenshot). Now image/video/audio/PDF all render `MediaArtwork banner` (images keep tap-to-open). (2) **Files list view** never rendered `MediaArtwork` at all (the ternary was `view === 'grid' && …`), so photos/videos showed plain icons in list rows while grid view worked — both views render thumbnails now. (3) **Duplicates rows** were checkbox + static icon + name: they now carry real `MediaArtwork` thumbnails. (4) **Items with an empty mime** (extension-classified files, e.g. some .mkv/.avi rows) failed `supportsDevicePreview` and never even asked Android for a frame; the gate now accepts the item `kind` alone, and `DeviceScannerPlugin.getThumbnail` resolves the real type via `ContentResolver.getType` when the mime parameter is empty (Java side DEVICE-UNVERIFIED, CI compiles). (5) **PhotoEditor was a guaranteed black screen**: the `<img>` only rendered when `fitted.w > 0`, but `fitted` needs `natural` from that same img's `onLoad` — a deadlock, so Draw/Crop/Adjust always showed the toolbar over black. The photo now mounts in a 1×1 invisible bootstrap (`imageReady` state), becomes visible the moment it is measured, and re-bootstraps when Apply produces a new working image. MediaArtwork routing also changed: audio → `getArtwork` (embedded album art), everything else → `getThumbnail` (frames videos, tolerates non-content URIs). New tests: MediaArtwork routing + render (4), PhotoEditor bootstrap (1), FilesModule details/list/duplicates previews (3). Debugging note for posterity: reading a component's DOM after `root.unmount()` returns an empty container — React clears the tree on unmount; assert before cleanup (this cost a while in MediaArtwork.test).
- **Tester round 2 (2026-11-20, device screenshot):** (1) The player's Playback sheet showed "Video quality, audio & subtitles" for music and tapping it crashed the app. The row now renders only for video items (`currentItem?.kind === 'video'`), and the whole track path is crash-proof: `NativeMediaPlayerPlugin.listTracks` and `PlaybackService.describeTracks` catch `RuntimeException` and degrade to an empty list (an exception inside a plugin method kills the process — the likely device crash). (2) Hardware Back closed the app instead of navigating back: the old scheme relied on webview history sentinels, which a webview crash/reset breaks. `startHardwareBackHandling` now listens on Capacitor's core App plugin (`registerPlugin('App')`, no new dependency) — Back closes the top-most layer, then walks the tab to Home, and exits only via `App.exitApp` when nothing is left; sentinels are skipped on Android (`handleHardwareBack` unit-tested). (3) **Welcome back** screen (`components/WelcomeBack.tsx`): on `appStateChange` (Capacitor App plugin) or `visibilitychange` (web), returning after ≥4 minutes shows "Welcome back · you were away for X · Continue"; shorter switches stay quiet. (4) **Paste your own lyrics:** the lyrics panel gained "Paste your own lyrics" (empty) and "Edit or replace these lyrics" (existing) — a compact Sheet with a textarea; LRC keeps its timestamps, plain lines spread across the track (`normalizePastedLyrics`, unit-tested); "Save lyrics" persists to `metadata.lyrics` (used by the resolveLyrics chain first), "Forget for this track" removes them.
- **Lyrics feature (2026-11-20):** the lyrics panel used to swap the audio URI's extension for `.lrc` and read that "file" — impossible for MediaStore `content://media/…/12345` URIs, so lyrics were effectively always empty. New resolution chain in `services/lyrics.ts` (`resolveLyrics`): stored `metadata.lyrics` → **embedded tags** via new native `NativeMediaPlayer.readEmbeddedLyrics` (`EmbeddedLyrics.java` parses ID3v2 USLT/SYLT v2.2–2.4 incl. UTF-16/unsync, FLAC Vorbis `LYRICS`/`UNSYNCEDLYRICS`, MP4 `©lyr` with moov-at-tail fallback; 16 MB head/tail caps) → sidecar `.lrc` (kept for URIs that can express it) → **LRCLIB** online lookup (`api/get` then `api/search`, 10 s timeout, no key). Synced text renders with `parseLyrics`; plain text gets an even spread across the track (`pseudoTimedLines`). Fetched/embedded lyrics persist to `metadata.lyrics` so repeats are offline. `loadLyrics` guards the track-change race. Unit-tested (10 tests in `services/__tests__/lyrics.test.ts`); `EmbeddedLyrics.java` compile-checked in CI, DEVICE-UNVERIFIED.
- **Full verification sweep (2026-11-20, 4 parallel audits of every module + JS↔native plugin parity):** plugin parity clean (all 10 plugins' methods, event payloads, manifest, registration match). Fixed: **CRITICAL — in-app reminder banner Dismiss/Open never called `getPlatform().alarm.stop()`, so the alarm rang up to 10 minutes after dismissal** (now stopped in both handlers); PhotoViewer shows "Delete from device" only for `content://media/` files on Android and hides "Move to OG Trash" for already-trashed photos; edit menu items disabled while the bitmap failed to load; MediaActionsSheet/RenameDialog/VideoTrimSheet/Movies delete dialog/NoteRow destroy dialog now register `useBackClose` (Back closed the layer beneath them); web repeat-one resumes after rewind (stalled before); seek input disabled while duration unknown; "Up next" count subscribed reactively; queue X hidden on the playing row; MusicModule long-press flag reset on mouse press; Files selection bar counts/acts on the same visible subset; `StorageSection.emptyTrash` and Movies `deleteOrganization` surface storage errors instead of unhandled rejections; `useNotes.createNote` catches failures and all callers handle null. Known observations (deliberate, not fixed): Movies delete is hard-delete only (no OG Trash option yet); `buildAttentionInbox`/`planHiddenScan`/`shareTextFor` are exercised by tests only; Projects is a read-only aggregation, not CRUD.
- `npm run build` — `tsc -b && vite build` green. Main chunk ~700 kB (gzip ~198 kB); DocumentReader + pdfjs load as a lazy ~350 kB chunk only when a PDF is opened. The two INEFFECTIVE_DYNAMIC_IMPORT warnings are gone (capacitor media-player and device-scanner imports are static now, matching how they are used elsewhere).
- `npx cap sync android` — finishes; web assets copied to `android/app/src/main/assets/public`.
- GitHub Actions CI green on `main` through commit `417e90f` (lint + test + build + Android compile).
- Still unverified: on-device discovery, playback, delete-confirmation flows, and the Android alarm service behaviour (no SDK/emulator in this environment).

## Tester round 4 (2026-11-25)

- **Title bar no longer parks in the status bar.** The bar used to hide with `-mt-14`, which moved it up by its own height *inside* the safe-area padding: on phones reserving 24–48px there, the last strip of the bar stayed visible under the clock while the list scrolled beneath it (Files, Music and Movies all showed it). The mobile header now lives in a collapsing `overflow-hidden` slot (`h-14` → `h-0`, inner `-translate-y-full`, 220 ms) and is opaque, so it leaves the screen whole; the list keeps starting below the safe area instead of running into the status-bar strip.
- **Native video playback no longer triggers the app lock.** The native video player is a separate Android activity (`NativeMediaPlayerActivity`), so the WebView counted the whole film as "hidden" and returning after more than the 15 s background grace called `logout()` — the fingerprint lock appeared as if OG had been left. `services/auth/autoLock.ts` now has `beginTrustedAbsence()`: an absence OG itself causes, which suppresses the return lock and the idle timer until it is released. `platform/capacitor/mediaPlayer.ts` opens one for video sessions only (audio stays in the React player and never covers the WebView) and releases it when the activity returns; a release that lands while the WebView is still hidden is deferred to the first visible frame, because the activity result can arrive first. Covered by `services/auth/__tests__/autoLockTrustedAbsence.test.ts` (2 tests). Device-unverified: the fix depends on the native activity result arriving as the plugin promises, which only CI can compile here.

## Documentation pass (2026-11-25)

- **README rebuilt** around the app itself: hero explainer clip, a screenshot gallery, what each module actually does, honest limits (Android-first, no F-Droid, device codec support, CI compiles Java only) and links to the docs in this repo.
- **`docs/media/`** holds the generated explainer: `og-explainer.mp4`, `og-explainer.gif` (README), `og-explainer-poster.png`, the reproducible renderer `make-explainer.py`, the Inter variable font and a README explaining that the clip is a design animation, not a screen recording. Regenerating needs only Pillow + ffmpeg (~30 s).
- **`docs/screenshots/`** holds five 430 × 932 @2× captures of the browser build with a seeded 27-item sample library (Home, Files, Music, Movies, Notes). They are real renders of the app, not mockups.

## Remaining work, in priority order

1. Verify Android discovery, hidden-file visibility, duplicate hashing, and system-confirmed deletion on a device. Preserve the SAF/MediaStore limits documented above.
2. Feature batch: sharing, backgrounds, attachments/voice notes, in-app reminders all done (163/163 tests). E1 done + verified: closed-app Android notifications via `@capacitor/local-notifications` (exact alarms while closed, Snooze 10m/Dismiss, POST_NOTIFICATIONS flow, `ReminderBootReceiver` + `ReminderStorePlugin` reboot restore). E2 done + verified on the JS side: volume-boost alarm — `AlarmService.java` (escalating STREAM_ALARM 0→max over 15s, swell cycle, 10-min auto-stop, volume save/restore, wake lock + foreground service), `AlarmActivity` full-screen turn-off page, Trigger/Boot receivers, any library song as ringtone (`metadata.alarmSoundUri`, "Sound" row in the reminder popover), tested escalation/pattern helpers (`services/alarmTone.ts`). Java/manifest/service behaviour is DEVICE-UNVERIFIED (no SDK/emulator here). **Alarm sounds that actually ring (2026-11-20 fix):** the picker used to store the raw `content://` URI; its SAF grant expires after reboots/restarts, so the native player failed at fire time and the default tone played. Now picking a sound snapshots it immediately: `AlarmSoundStore.java` (Alarm plugin `prepareSound`) decodes the audio track, re-encodes the chosen portion to AAC and writes `filesDir/alarm-sounds/<noteId>.m4a` (5-minute cap, atomic rename); the stable `file://` URI lands in `metadata.alarmSoundFile` and `services/reminders.ts` schedules alarm + notification with it (raw URI stays as fallback); `clearSound` deletes the snapshot for Default/None. **Portion selection:** From/To sliders in the reminder popover (debounced re-prepare), looped WebAudio preview (`services/alarmPreview.ts` — `decodeAudioData`, so the tester hears the exact selection), bounds persisted in `metadata.alarmSoundStart/End`. `clampPortion` + scheduling-with-snapshot are unit-tested.
3. Finish any remaining Files/search/storage-insight UX. (Vault encryption at rest is done — see Auth and vault above.)
4. Defer desktop/Tauri until mobile is comprehensive; the Tauri adapter remains a stub.
5. Consider LAN sync and on-device AI only after the mobile foundation is complete, following the implementation plan.

## Media power backlog

`docs/POWER-ROADMAP.md` is the full Music/Movies/alarms blueprint: baseline audit, P0 basics, power/wow features (dock, queue, lyrics, sleep timer, subtitles, gestures, stats overlay, MediaSession lock-screen controls, alarm-from-any-song), and the wave order. Build strictly in wave order, one wave at a time.

## Privacy lockdown backlog

P0 shipped and verified (165/165 tests): screenshot/recording block toggle (`PrivacyPlugin` + FLAG_SECURE applied live and at cold start), private lock-screen notifications (dual public/private channels, reminder content redacted until unlock). Both in Settings -> Privacy with persisted stores. Dropped the planned clipboard auto-clear: platform clipboard APIs are too unreliable for it to be trustworthy, and Android already surfaces clipboard access — don't claim protection we can't deliver.

`docs/PRIVACY-ROADMAP.md` holds the rest: P1 exposure warnings (overlay/ADB/accessibility), panic lock; P2 audits (permissions/network/data inventory). Run these before or interleaved with the media waves, still one at a time.

`docs/DOCUMENTS-ROADMAP.md` is the research-workstation blueprint for the documents layer: PDF reader + sticky-note annotations, ABNT/NBR 6023 + APA/MLA/Vancouver/ISO 690 citation engine with reference manager, an AI-free "smart" whiteboard (snap/arrange/connect/templates), the rules-based folder organization system with Projects/Courses views, and the integrity/quarantine/hidden-content inspector. Wave order D0–D5 included; run them after the media waves, still one at a time.

## Useful references

- Research briefs: `../gia-app/docs/research/*.md` and `../gia-app/docs/design/research-*.md`.
- Media architecture: `src/platform/capacitor/mediaPlayer.ts`, `android/app/src/main/java/com/og/library/NativeMediaPlayerActivity.java`.
- Discovery: `src/platform/capacitor/deviceScanner.ts`, `android/app/src/main/java/com/og/library/DeviceScannerPlugin.java`, `src/services/discovery/duplicates.ts`, `src/services/discovery/hidden.ts`.
- Shared library: `src/store/useLibraryStore.ts`, `src/services/libraryStorage.ts`.

## Documentation and Settings polish (2026-11-26)

Added `CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`, `docs/TESTING.md`, GitHub issue forms (bug, feature, documentation), issue contact links and a pull-request template. README now links them and names Alpha1 Studio's other public products. Settings gained "Try our other products" (`src/components/settings/OtherProductsSection.tsx`) with the company website, BLACKBOX, GIA, GIA Cowork and an all-projects link. `e2e-settings.py` covers the section. Verified: lint, tsc, 476 unit tests, build, settings 24/24, polish 95/95, full 30/30, and a 360px visual pass with no sideways overflow. Committed as `e24f2b4`.

## Private beta distribution (2026-11-26)

Chosen route: **private beta first**. The repository is already private, so the beta will live as a draft GitHub release with an invite-only release-signed APK. The public website repo (`alpha-1-design/alpha1studio`) is deliberately not used for hosting because it is public.

- `android/app/build.gradle` now reads release signing from `OG_RELEASE_KEYSTORE`, `OG_RELEASE_STORE_PASSWORD`, `OG_RELEASE_KEY_ALIAS` and `OG_RELEASE_KEY_PASSWORD`; without them, release remains unsigned and local dev is unchanged.
- `.github/workflows/build-apk.yml` decodes the keystore from GitHub secrets, builds `assembleRelease` when signing is configured, uploads `og-release-*`, and requires signing for any `v*` tag. Tagged builds create a **private prerelease** with the signed APK plus a `.sha256` checksum. Debug artifacts remain for day-to-day CI. Drafts were avoided because GitHub only shows drafts to write-access users; the repository itself is private, so a published prerelease is still invite-only.
- Android `versionCode` is now `3` (`versionName` stays `0.2.0`; the beta tag is `v0.2.0-beta.1`). The debug APK and the beta use different signatures, so testers must uninstall the debug build first; this loses local data and must be called out clearly.
- `docs/PRIVATE_BETA.md` documents access, install, permission rationale, feedback, privacy limits, checksum verification and signer fingerprint.
- A one-time `bootstrap-signing.yml` workflow generates a dedicated 2048-bit RSA release key; its material is transferred into repository secrets and the temporary workflow/artifact are removed afterwards. Never commit the keystore.

## Public beta mirror (2026-11-26)

The user decided to make the **APK download public** while keeping the source private. Created public repo `alpha-1-design/og-beta` with only the signed APK, `.sha256`, signing fingerprint, brand icon, public README and release notes. Published prerelease `v0.2.0-beta.1` there: https://github.com/alpha-1-design/og-beta/releases/tag/v0.2.0-beta.1. Verified the release page and APK asset return HTTP 200 without authentication, and `alpha-1-design/og-app` is still PRIVATE. `docs/PRIVATE_BETA.md` and README now point to the public mirror as the only approved public surface.

## Search smoothness pass (2026-12-08)

Pulled `main` to `61e06f6` (brand icon, launch docs, release signing) and spent the pass on the cost of typing and of the library refresh, not on new surfaces.

- **Typing no longer lowercases the whole library.** `matchesSearch` used to `toLocaleLowerCase()` every searchable field of every item on every keystroke — including full `lyrics` and note `body` text — and the Field list was rebuilt from scratch each time as well. The field list is now cached per item object (`WeakMap`, valid because store updates replace items instead of mutating them) and the query becomes one escaped case-insensitive matcher reused across the pass (`services/search/fields.ts`). Regex characters in a query are matched literally, covered by tests. Measured on a synthetic 3,000-track library with lyric-sized metadata: 17.0 ms → 2.3 ms per pass.
- **Search no longer rebuilds its index on every library change.** `SearchModule` constructed a fresh `LibraryIndex` inside `useMemo([items])`, so a playback progress save (every 10 s while music plays) re-tokenized every note body and lyric sheet behind the search screen. `LibraryIndex.sync()` now adds only new or replaced items and drops removed ids; untouched items keep their postings. `matchesText` goes through the same cached matcher instead of lowercasing a joined haystack per item per query.
- **Thumbnail decodes are queued instead of fired all at once.** A fast scroll used to issue one native decode per visible cell simultaneously; `MediaArtwork` now runs at most four (`MAX_CONCURRENT_DECODES`) and a synchronous native throw becomes a normal rejection so one bad URI cannot stall the queue.
- **Dropped after measuring:** a shared `Intl.Collator` for title sorting. It measured 0.7 ms against 0.2 ms for `localeCompare` on 3,000 titles (V8 already fast-paths ASCII), so the change would have been a regression and was reverted.
- Verified: `npx tsc -b --noEmit`, `npm run lint`, `npm run test:run` (479 tests / 82 files), `npm run build`. No device verification this round; the decode queue changes native bridge timing but not the plugin API.

## Experience pass (2026-12-08, round 2)

Tester feedback: the app keeps rebuilding its index, movies had no delete action, the palette reads flat, and there is room for a proper lyrics stage, cover-art lookup, dark-by-default and a What's New page.

- **Indexes stop rebuilding.** `SearchModule` now owns one session-wide `LibraryIndex` instead of building a fresh one each time the screen mounts, and it is updated in place (`sync`) as items change. Automatic device discovery also no longer runs on every cold start: the "last scanned" mark moved from `sessionStorage` (Android clears it with the process) to `localStorage`, the window is 30 minutes, and unlocking only re-reads the library when a scan actually produced items. Manual Refresh buttons still scan immediately.
- **Videos delete from anywhere.** `MoviesModule` required a `content://media/` path, so SAF movies and filesystem-walked videos showed no Delete action at all. It now matches Files: MediaStore rows go through Android's own confirmation, other readable storage is deleted through `deleteFile` after OG asks, and the confirmation explains which one is happening.
- **Immersive lyrics stage** (`components/player/LyricsStage.tsx`, opened from the player's lyrics panel): full-screen, cover-palette colour pools drifting behind the words, the active line scaled and glowing, the rest sitting back behind a vignette. Timed lines seek on tap, a progress bar and play/pause sit at the bottom, and a rotate control turns the whole board sideways for a lyric-video read. Hardware Back closes it; reduced-motion stops the drifting.
- **Cover-art lookup** (`services/coverArtSearch.ts`): songs without a cover get "Find cover", which opens an image search for "album + artist" in the system browser through a new `openExternal` plugin method (http/https only). OG itself opens no socket — the library stays offline and no permissions were added.
- **Dark by default.** `config.json` and the appearance store now default to dark; first paint, the store mirror and the tests agree.
- **What's New in Settings** (`components/settings/WhatsNewSection.tsx`): per-version highlights with a "New" badge that clears once opened.
- **Depth pass.** New `--bg-glow-*`, `--surface-sheen` and `--edge-light` tokens per theme, a two-pool ambient glow behind the shell, richer card/panel shadows and a stronger glass blur. Cards read lit from above instead of flat.
- Verified: `npx tsc -b --noEmit`, `npm run lint`, `npm run test:run` (484 tests / 83 files), `npm run build`. The `openExternal` Java method is CI-compile-only; nothing in this batch was checked on a device, and the lyrics stage and palette were not visually inspected in a browser this round.

## Artwork, lyrics and equalizer (2026-12-08, round 3)

Tester feedback: cover art should be searched and chosen inside OG and stay on the
track permanently, lyrics search should work the same way and be switchable in
Settings, and Music had no equalizer at all.

- **In-app artwork picker** (`components/media/CoverArtSheet.tsx`,
  `services/coverArtLookup.ts`). Opening "Cover" on a song or film searches iTunes
  immediately with its album/artist or title, shows a grid of covers, and the one
  tapped is downloaded through the native bridge, redrawn at 600 px as a JPEG and
  stored in the item's own `metadata.artwork` with `artworkSource: 'custom'`. It
  survives restarts and works offline; "Remove cover" drops only that custom
  choice and leaves the file's embedded art alone. Replaces the round-2 browser
  hand-off (the old `openCoverArtSearch` helper remains unused).
- **In-app lyrics finder** (`components/player/LyricsSearchSheet.tsx`,
  `services/lyricsSearch.ts`). Available from the player's lyrics panel and from
  a song's details; searches LRCLIB, marks Synced vs Plain, previews the first
  line, and the chosen sheet is parsed and saved to `metadata.lyrics` so the next
  play is offline. Timed sheets still centre and seek.
- **Online lookup is a setting** (`store/useLookupStore.ts`, Settings → Online
  lookup, default on). Off means both pickers refuse before any request and
  `resolveLyrics` skips its automatic LRCLIB fallback; stored, embedded and
  sidecar lyrics and saved artwork keep working.
- **Native https GET** (`DeviceScannerPlugin.httpGet`): Android-side fetch, so the
  WebView's CORS rules cannot block a cover download. https only, 12 s connect,
  20 s read, 8 MB cap, and it runs only from an explicit search or cover tap.
- **Five-band equalizer** (`services/equalizer.ts`, `store/useEqualizerStore.ts`,
  `components/player/EqualizerSheet.tsx`): on/off, Flat/Bass/Warm/Vocal/Rock/Pop/
  Jazz/Classical presets and per-band sliders (−12…+12 dB). Reachable from the
  Music filter row and the player's Playback menu. Saved in `app-settings` and
  re-applied on launch/next track. Android uses `android.media.audiofx.Equalizer`
  attached to ExoPlayer's audio session with our five centres mapped onto the
  device's band count; the web build uses biquad filters on the audio element.
- Verified: `npx tsc -b --noEmit`, `npm run lint`, `npm run test:run` (498 tests /
  86 files), `npm run build`. Java changes are CI-compile-only and the equalizer
  was not heard on a device; the pickers were not clicked through in a browser.

- **Resume after relaunch.** `services/playerSession.ts` stores the current track,
  queue, position, speed, shuffle/repeat in `localStorage` (debounced, capped at
  200 queue entries). The store hydrates it paused on the mini player, and the
  first play re-opens the engine at the saved position. Closing the player clears
  the snapshot. Tests cover round-trip, junk rejection, clamping and clearing.
- **Headphones and focus.** `PlaybackService` now pauses on
  `ACTION_AUDIO_BECOMING_NOISY`, pauses on transient focus loss (calls) and ducks
  to 25% for `CAN_DUCK`, restoring full volume on gain.

## Library and playback depth (2026-12-08, round 4)

Tester feedback: the gaps listed after round 3 should be real, not a note in the
hand-off.

- **Manual playlists** (`services/playlists.ts`, `store/usePlaylistStore.ts`,
  `components/music/PlaylistSheets.tsx`): create, name, delete, add from any
  track's menu, remove one track or select many. Stored in the `playlists`
  database store as ordered ids; tracks that leave the library are skipped, never
  resurrected. The Music screen gets a Playlists chip that opens the list and
  filters to the chosen list, with the active name in the header.
- **Albums / Artists / Folders** view switch in Music; "Recently played" joins the
  sort menu, and folder grouping falls back to "Unsorted" when a file has no path.
- **Multi-select in Music and Movies**: a Select chip turns rows/posters into
  checkboxes with a bottom bar. Music queues, likes or removes the selection from
  OG; Movies marks watched/unwatched, adds to the watchlist or removes from OG.
  "Remove" never touches the file on the device.
- **Sleep timer** fades the last 15 s and pauses on Android
  (`PlaybackService.setSleepFade`, plugin `setSleepFade`) and in the web player;
  "End of track" sets the deadline to the current track's end. Pausing cancels
  the fade and resuming re-arms the remaining time.
- **Lyric nudge**: ±0.5 s controls in the lyrics panel, saved per track as
  `metadata.lyricsOffsetMs`; stage and active-line highlighting both use the
  shifted times.
- **Series auto-advance**: films now play with the filtered list as their queue,
  so the next episode starts when one ends instead of stopping dead.
- Not done in this round, and not claimed: gapless/crossfade, ReplayGain-style
  volume levelling, attaching an external subtitle file from storage, subtitle
  size/timing, video zoom/tap-lock, trash auto-purge, EXIF details, per-output
  equalizer memory.
- Verified: `npx tsc -b --noEmit`, `npm run lint`, `npm run test:run`,
  `npm run build`. New Java is CI-compile-only; sleep fade and series advance were
  not heard on a device.

## Catalog search, lyric motion and automatic discovery (2026-12-09, round 5)

Tester feedback: link lookups found only one catalog, the lyrics stage looked
flat and froze on one screen, the music list looked capped, and new files needed
a manual rescan.

- **Two catalogs per lookup.** Lyrics search now queries LRCLIB and lyrics.ovh in
  parallel (`services/lyricsSearch.ts`); a failing provider never hides the other,
  results carry their source, and the automatic lookup in `resolveLyrics` asks
  lyrics.ovh when LRCLIB has nothing. Cover search queries iTunes **and** Deezer
  (`services/coverArtLookup.ts`), interleaves the two lists, shows the source on
  each tile, and retries once with the track title when the album query returns
  nothing.
- **Lyrics stage alive.** Added a fixed aurora wash (independent of the cover, so
  a near-black cover cannot leave a blank stage), 64 seeded twinkling stars, and
  fixed the auto-scroll origin bug: lines were measured against the rotated
  wrapper, not the scroller, so the board barely moved. Plain (untimed) sheets
  now advance one line at a time with the track instead of standing still, and
  the inline player panel does the same with an honest "estimated" note.
- **Music starts on Songs.** The list opens as one flat, complete track list
  (`MusicView = 'songs'` default) with an "N shown" count; Albums / Artists /
  Folders are still one tap away. This removes the "only 20 songs" impression
  that the album grid could give on a 1000-track library.
- **Discovery without a rescan.** The automatic scan runs on unlock and again on
  every return to the foreground (throttled to 2 minutes instead of 30), and the
  library store is re-read even when nothing changed, so new downloads and
  recordings appear by themselves.
- Verified: `npx tsc -b --noEmit`, `npm run lint`, `npm run test:run`,
  `npm run build`. The star field, the scroll motion and the second catalogs were
  not seen on a device.

## Whole-device coherence pass (2026-12-10)

Tester feedback: the app felt half-finished, hid SD/storage, wrapped Movies
facets, had bare folders, flat type, too much helper copy, and boring generated
covers. This round addressed those surfaces before the equalizer rebuild.

- **Storage is first-class.** New typed `StorageVolumeInfo` contract
  (`src/types/StorageVolume.ts`), native `DeviceScanner.listStorageVolumes()`
  with internal/SD/allowed-folder kinds and states, TS bridge with web/older-native
  fallback, one-read-per-session volume store, and migration from legacy
  `metadata.volume` values. Files, Music, Movies and Home now show real location
  filters/counts; media detail lines carry a friendly location label.
- **One filter rail.** Movies now puts locations, watch status, Series, genres,
  organizations and Select in one horizontal scroller instead of wrapped rows.
  Files/Music/Movies share `LocationChips`.
- **Folders look like folders.** Replaced the outline with `FolderBrowser`:
  storage sections, large folder cards, big folder icon, item count, two sample
  rows and breadcrumb navigation. Lark-style card structure, not just colour.
- **Less noise.** Removed self-evident helper/instruction copy from the folder
  view, Files grid, duplicate review, Home, Music charts and organization manager.
  Kept status, error, permission, legal and recovery copy.
- **Typography.** Bundled Patrick Hand locally for section-label headings only
  (`og-section-label`); body copy stays DM Sans. Folder storage labels, Home,
  Music, Movies, Search, Settings and media detail section labels use it.
- **Generated cover art.** `services/coverArt.ts` now renders eight deterministic,
  fully local SVG styles — Galaxy (default), Black hole, Moon, Nebula, Aurora,
  Grid, Riso and Signal. Files now uses generated art for every item without a
  real thumbnail, so the old `AUDIO` icon tiles are gone. Settings → Cover art is
  a single row that opens its own page with large previews; the choice persists
  in appearance settings and applies across Files, Music, Movies and the player.
  Real device artwork and stored covers always win. No network requests added.
- Files changed: `src/services/coverArt.ts`, `src/store/useAppearanceStore.ts`,
  `src/modules/settings/SettingsModule.tsx`, `src/modules/media/MediaArtwork.tsx`,
  `src/modules/files/FilesModule.tsx`, `src/modules/files/FolderBrowser.tsx`,
  `src/modules/home/HomeModule.tsx`, `src/modules/music/MusicModule.tsx`,
  `src/modules/movies/MoviesModule.tsx`, `src/components/player/PlayerSurface.tsx`,
  `src/components/player/TrackQueueActions.tsx`, `src/styles/{tokens,globals}.css`,
  plus the new storage types/services/store/filter component and their tests.
- Added `android.content.Context` import to `DeviceScannerPlugin.java`; Java is
  CI-compile-only here and the new volume listing/thumbnail behaviour is
  DEVICE-UNVERIFIED until tested on a phone.
- Verified: `npx tsc -b --noEmit`, `npm run lint`, `npm run test:run`
  (522/522 across 89 files), `npm run build`, plus 360×800 Playwright captures in
  `outputs/og-review/`. Pre-existing Vite `__dirname` warning and test `act(...)`
  warnings remain; no functional failure.

## C3 equalizer rebuild + permission shortcuts (2026-12-10)

- **Premium UX research.** Compared Lark Player screenshots the tester sent on
  Telegram (10 vertical bands, numeric gain values, handwritten labels, large
  preset cards, device chip) with Poweramp, Poweramp Equalizer, Wavelet and
  Equalizer314. Their common patterns: more bands, visible per-band values,
  per-output presets, a live spectrum, and visual preset cards instead of a bare
  slider list.
- **Ten-band Lark-style equalizer.** `EQ_FREQUENCIES` is now
  31/63/125/250/500/1k/2k/4k/8k/16k. `EqualizerSheet` shows draggable vertical
  bands with live values, frequency labels, a faint live spectrum, and a two-column
  grid of icon preset cards: Custom, Save sound, HipHop, Rock, Electronic,
  Heavy metal, R&B, Folk, Bass booster, Vocal booster, Treble booster, Warm,
  Jazz, Classical, Cinema, Acoustic, Effects and Output. Old five-band settings
  migrate by nearest frequency. Effects and Output open inline panels; custom
  presets save/load/delete in place.
- **Per-output memory.** `outputPresets` remembers a chosen sound per
  Auto/Headphones/Speaker/Bluetooth and restores it when that output is selected.
  A/B bypass, custom presets, bass/space/loudness, reverb and output trims all
  survive the redesign.
- **Live spectrum.** Web Audio gained an `AnalyserNode`; Android gained a
  `Visualizer` attached to the ExoPlayer audio session, exposed through
  `NativeMediaPlayer.getSpectrum()`. The sheet polls it every 90 ms. Both paths
  fail soft to zeros.
- **Android permission change path.** Runtime permission choices made during
  onboarding/scanning are Android-owned and can already be changed in Android
  Settings, but OG offered no shortcut. Added `PrivacyApi.openPermissionSettings`
  plus `PrivacyPlugin.openPermissionSettings` and Settings → Device access with
  "Media access" (app permission screen) and "All files access" (special app
  access). Web/Tauri have no entry; the section is native-only.
- Files changed: `src/services/equalizer.ts`, `src/services/spectrum.ts`,
  `src/store/useEqualizerStore.ts`, `src/components/player/EqualizerSheet.tsx`,
  `src/platform/{index,runtime}.ts`, `src/platform/web/equalizer.ts`,
  `src/platform/capacitor/{privacy,mediaPlayer}.ts`,
  `src/modules/settings/SettingsModule.tsx`,
  `android/.../PlaybackService.java`, `android/.../NativeMediaPlayerPlugin.java`,
  `android/.../PrivacyPlugin.java`, and their tests.
- Verified: `npx tsc -b --noEmit`, `npm run lint`, `npx vitest run`
  (530/530 across 90 files), `npm run build`, and 360×800 captures
  `70-c3-sound-studio.png`, `72-c3-sound-studio-effects.png`,
  `73-c3-sound-studio-output.png`. Java changes are CI-compile targets only:
  Android Visualizer, effect chain and permission screens remain DEVICE-UNVERIFIED
  without a phone/SDK here. Pre-existing Vite/test warnings unchanged.

## Storage lifecycle, SD transfer, output switching and headroom (2026-12-10)

- **SD lifecycle is now event-driven.** `DeviceScannerPlugin` registers a
  non-exported `BroadcastReceiver` for media mounted/unmounted/removed/ejected
  actions and emits `storageVolumesChanged`. The web bridge exposes
  `deviceScanner.onStorageVolumesChanged`; `App.tsx` refreshes volume chips and,
  when a card returns while unlocked, calls `autoDiscoverLibrary(true)` so the
  routine scan cooldown cannot swallow a hot-plug event. Library records are
  kept when a card leaves; the UI marks the volume "Not inserted · indexed items kept".
- **Real cross-volume storage.** `listStorageVolumes()` now adds `StatFs`
  total/free/used bytes per physical volume. `StorageVolumeInfo`,
  `normalizeStorageVolumes()`, `buildVolumeUsage()` and `volumeUsedPercent()`
  carry those numbers through. Settings → Storage shows a row for Internal
  storage and each SD card with real device capacity plus OG's indexed size,
  then a "What is taking the space" breakdown, largest items, trash cleanup,
  and a refresh button. Web builds honestly say capacity is unavailable and
  show only indexed sizes.
- **Copy and move to SD card.** Added SAF writable-folder selection and
  `DeviceScanner.copyToFolder()` with native streaming, sanitised filenames,
  duplicate avoidance and per-file errors. Files details, the long-press action
  sheet, and multi-select now offer "Copy to SD". A guarded "Move to SD" flow
  copies first, then deletes originals only for confirmed copies; any failed
  deletion is reported without claiming the move completed. Originals are never
  deleted when a copy fails.
- **Onboarding permission framing.** Native onboarding now inserts a
  "Choose what OG can see" step before passphrase setup. It explains Allow all,
  Allow limited and Don't allow, links to Settings → Device access, and says
  Android owns the final choice. Privacy copy was corrected: online lookup now
  defaults OFF and the onboarding promise reads "No account, no telemetry.
  Online lookups are opt-in." Existing opt-ins still work; new installs are offline.
- **Automatic output switching.** New `AudioOutputPlugin` uses Android's
  `AudioDeviceCallback` to report headphones/Bluetooth/speaker changes. `App.tsx`
  restores the remembered equalizer sound for the new output through
  `useEqualizerStore.applyDetectedOutput()`. The Output panel now states that a
  remembered sound is restored automatically.
- **Headroom protection and spectrum polish.** Equalizer settings gained
  `autoHeadroom` (default on), `peakBoostDb()`, `headroomDb()` and
  `clippingRisk()`. Web Audio adds a preamp `GainNode`; Android
  `PlaybackService.setEqualizer()` accepts `headroomDb` and keeps the trim
  separate from ducking and sleep fades. The Effects panel shows a live guard
  state and switch. Web spectrum now builds its analyser on demand even when
  EQ is off and uses log-ish bin mapping with lighter smoothing.
- Files changed: `DeviceScannerPlugin.java`, `AudioOutputPlugin.java`,
  `MainActivity.java`, `NativeMediaPlayerPlugin.java`, `PlaybackService.java`,
  `src/App.tsx`, `src/components/onboarding/Onboarding.tsx`,
  `src/components/settings/StorageSection.tsx`,
  `src/components/player/EqualizerSheet.tsx`,
  `src/modules/files/FilesModule.tsx`, `src/modules/settings/SettingsModule.tsx`,
  `src/platform/capacitor/{deviceScanner,mediaPlayer}.ts`,
  `src/platform/capacitor/audioOutput.ts`, `src/platform/web/equalizer.ts`,
  `src/services/{equalizer,storageUsage,deviceLibrary,useLookupStore}.ts`,
  `src/store/{useEqualizerStore,useStorageVolumesStore}.ts`, and new tests.
- Verified: `npx tsc -b --noEmit`, `npm run lint`, `npx vitest run`
  (536/536 across 92 files), `npm run build`, and 360×800 captures including
  `80-storage-overview.png` and `72b-headroom-effects.png`. All new Java paths
  (hot-plug receiver, SAF write/copy, audio-device callback, effects/headroom)
  are DEVICE-UNVERIFIED: no Android SDK/emulator is available in this
  environment. Pre-existing Vite `__dirname`, chunk-size, dynamic-import and
  test `act(...)` warnings remain non-fatal.

### Round 6 — sheet entry no longer shows the screen behind it (tester)

- Tester report: tapping the player's three-dot menu (and other sheet buttons)
  showed the full player screen for a moment before the panel appeared.
- Cause: `@keyframes og-sheet-in` started at `opacity: 0`, so for the first
  ~300 ms every `Sheet` panel was transparent and the view underneath painted
  through it. Every modal in the app uses this one primitive.
- Fix: the panel keyframe now animates position and scale only and is opaque on
  its first frame; the scrim fade is 120 ms (was 200 ms) and the panel entry is
  260 ms (was 300 ms). Files: `src/styles/globals.css`,
  `src/components/ui/Sheet.tsx`.
- Verified in this workspace: `npx tsc -b --noEmit`, `npm run lint`,
  `npm run test:run` (536/536 across 92 files), `npm run build`. The visual
  difference is DEVICE-UNVERIFIED: no Android device or emulator here, and the
  web build has no library to open the player with.

### Round 6b — the same first-frame flash outside `Sheet`

Checked every full-screen overlay that does not use `Sheet`: `LyricsStage`,
`PhotoViewer`, `PhotoEditor`, `VideoSurface`, `DocumentReader`, `EpubReader`,
`TextViewer`, `LegalPage`, `WhiteboardCanvas`, `FileInfoSheet`,
`MediaActionsSheet`, `VideoTrimSheet`, `WallpaperSheet`, `RenameDialog`,
`CaptureSheet`, `ShortcutCheatSheet`, `WelcomeBack`, `IncomingMedia` fallback.
They mount with a solid background and have no opacity lead-in, so they were
already correct.

Two shared animations still started transparent and were fixed the same way:

- `og-view-forward` / `og-view-back` (`src/styles/globals.css`): the module
  view fades in from opacity 0 on tab switches when the browser has no View
  Transitions API, so the shell background flashed first. Now movement only.
- `og-pop-in` (`src/modules/notes/notes.css`): note menus and the shortcuts
  dialog used it, so the notes screen showed through the panel while it opened.
  Now movement only.

### Round 6c — full-screen lyrics move and scroll; boot is never blank (tester)

- Tester report 1: the full-screen lyrics board is static, sits at the bottom and
  cannot be scrolled by hand.
  - The lyric list sat in a centred CSS grid wrapper with percentage heights. On
    the device the scroller had no definite height, so there was nothing to
    scroll, and a sheet flagged "synced" with no real timestamps left the follow
    line pinned. The board now uses a plain full-height scroller with fixed
    `38vh` spacers, `touch-action: pan-y`, line buttons are no longer `disabled`
    (a disabled control can swallow touches), a sync flag with no timestamps
    falls back to estimated timing, and the current line is centred again one
    frame after the portal first paints.
- Tester report 2: returning to the app after a while showed a blank screen for
  a few seconds before the right screen appeared.
  - `index.html` now paints an OG mark in the saved theme before the bundle
    loads; `src/main.tsx` removes it on the first React paint (and after 8 s at
    the latest, so a crash cannot leave it up). `MainActivity.onResume()` asks
    the WebView for a frame so a backgrounded WebView does not come back blank.
- Verified: `npx tsc -b --noEmit`, `npm run lint`, `npm run test:run`
  (536/536 across 92 files), `npm run build`. DEVICE-UNVERIFIED: no Android
  device here, scroll feel and the native resume path need a phone; the Java
  change needs the Android CI job to compile.

## 2026-12-16 — public repo consolidation

`alpha-1-design/og-beta` (download-only mirror) has been retired. `alpha-1-design/og-app` is now a public repository holding both the source and the signed APK prerelease `v0.2.0-beta.1`. The APK in this release is the refreshed signed build from 2026-12-15 (SHA-256 `867ecfe036c0975be6ac54928ff62593622f319a14e1a70f2f5f569a6348a923`), same signing key, versionCode 3. `docs/PRIVATE_BETA.md` was replaced by `docs/PUBLIC_BETA.md`; README and release notes now point here. No secret material is committed; the release keystore stays in GitHub Actions secrets.

## 2026-12-16 — beta.2 from latest CI

Created public prerelease `v0.2.0-beta.2` from CI run #49810076071 (commit `8024382`) with a freshly signed APK (SHA-256 `1598d3cc6316dd2e2fb3a67bbbc4b7ae38dd0cacaaebaa8c6a48c0d911307d6b`). Same signing key as beta.1; versionCode unchanged at 3. `docs/PUBLIC_BETA.md` and README updated to beta.2. Repo description added. og-beta confirmed deleted (404).

## 2026-12-18 — launch, resume and sheet transitions (tester)

Tester report: a black screen on cold launch, the same blank screen when returning after a few minutes of music playback, and a visible flash of the player before the three-dot menu and lyrics sheet settled. The earlier opacity-only fixes did not remove it on the device.

- **Splash artwork:** the flat green text badge in every `splash*.png` was stale. All light and dark splash resources now use the approved crystal `og-mark.png`, centred on cream (`#f3f1ea`) or ink (`#121311`). `drawable/splash_night.xml` (flat dark rectangle) was replaced by real dark drawables in every density/orientation bucket.
- **Splash motion:** `index.html` inlines the mark as a data URI so it paints on the first frame, then springs it in with two expanding rings and a rule that draws underneath. The mark itself is opaque on frame one; only transform moves. `src/main.tsx` holds the cover for at least 720 ms and removes it only after React has painted two frames, with an 8 s fail-safe. Reduced motion shows a static mark.
- **Resume:** `MainActivity.onPause()` now puts a branded `resumeCover` over the WebView before Android freezes it. `onResume()` restores the window/WebView background, resumes timers, forces layout/invalidation, then uncovers after two WebView frames with a 1.5 s fallback. No black gap while the compositor warms up.
- **Sheets:** the shared scrim is opaque from its first frame (no fade), and on touch pointers the panel entry animation is skipped so the screen underneath cannot read as a flash. `LyricsStage` now centres the current line instantly on open and only uses smooth scrolling for later line changes.
- Verified here: `npm run build` (tsc + Vite), `npm run lint`, `npm run test:run` (536/536 across 92 files), plus a 360×800 browser capture of the splash entrance with no console errors. DEVICE-UNVERIFIED: the native cover/resume path needs a phone and the Java change needs the Android CI job to compile.

## 2026-12-18 — new files appear without a manual scan (tester)

Tester report: after the first scan, a file that landed on the phone stayed invisible until "scan" was pressed again; a normal file manager showed it immediately.

- `DeviceScannerPlugin` now registers a `ContentObserver` on `MediaStore.Files.getContentUri("external")` with descendants, coalesces bursts for 900 ms, and emits a `libraryChanged` event. It is unregistered with the plugin; a device that refuses the observer keeps the existing unlock/resume scans.
- `deviceScanner.ts` exposes `onLibraryChanged`. `App.tsx` listens and calls `autoDiscoverLibrary(true)` (bypassing the two-minute cooldown), then refreshes the store. A 1.2 s guard stops a long copy job from becoming a rescan per file, and the existing `scanInFlight` join still applies.
- Verified: `npm run build`, `npm run lint`, `npm run test:run` (536/536 across 92 files). DEVICE-UNVERIFIED: MediaStore event delivery and native observer lifecycle need a phone and Android CI compile.
- Release prep: the tag-triggered workflow still wrote an invite-only release body pointing at the retired `docs/PRIVATE_BETA.md`. It now publishes a public prerelease pointing at `docs/PUBLIC_BETA.md`; README and public beta doc moved to `v0.2.0-beta.3`.
- Published `v0.2.0-beta.3` from commit `eca93a8` after CI (run `50277090433`) and the Android build (`50277090509`) both went green. Tag run `50278239187` created the public prerelease with signed APK `og-v0.2.0-beta.3.apk` (SHA-256 `81e22493143e0486e3a876e403dfc0f26b945c511fb880f807719ea7d7b1aebe`).
- The first `.sha256` asset had the CI path as its filename; the workflow now writes the bare filename so `sha256sum -c` works next to the downloaded APK, and the live asset was replaced with the corrected line.
