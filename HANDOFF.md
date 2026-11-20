# OG Handoff

Last updated: 2026-11-20

Status: Android-first app in progress. Full validation re-run 2026-11-20: lint clean, 316/316 tests pass (60 files), `npm run build` green, `npx cap sync android` completes. Vault items are encrypted at rest; the document reader (pdfjs) is code-split out of the main chunk.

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

## Validation status (2026-11-20)

- **Tester-reported fixes (2026-11-20):** (1) Deleting a photo never reached OG Trash — the photo viewer, detail panel and actions sheet ran the Android-confirmed hard delete (`requestMediaDelete` + `removeItem`) while the reversible `moveToOgTrash` dialog existed but was only wired for non-device files. Now "Move to OG Trash" is the primary action everywhere (PhotoViewer gained an `onMoveToTrash` prop + dialog), and "Delete <kind> from device" is a separate, clearly labeled destructive option (device files land in Android's own trash, restorable there — OG Trash only holds originals OG still has). (2) Music list timelines showed 0:00 for tracks whose `metadata.duration` the scanner could not measure (a 0 column is skipped in `DeviceScannerPlugin`) and nothing healed it. `usePlayerStore.syncPosition` now backfills `metadata.duration` (seconds) from the engine once per track, and `deviceLibrary.saveItems` carries a known duration forward across rescans like it already did for artwork. (3) The playback notification had no artwork because `PlaybackService.buildNotification` never set a large icon and `parseQueue` ignored artwork: queue entries now carry the scanner's `metadata.artwork` data URL (`PlayerEntry.artwork` → `mediaPlayer` JSON), and the service decodes it into `MediaMetadata.setArtworkData` + `setLargeIcon`. Java side DEVICE-UNVERIFIED (CI compiles).
- `npm run lint` — clean.
- `npm run test:run` — 351/351 tests across 64 files.
- **Lyrics feature (2026-11-20):** the lyrics panel used to swap the audio URI's extension for `.lrc` and read that "file" — impossible for MediaStore `content://media/…/12345` URIs, so lyrics were effectively always empty. New resolution chain in `services/lyrics.ts` (`resolveLyrics`): stored `metadata.lyrics` → **embedded tags** via new native `NativeMediaPlayer.readEmbeddedLyrics` (`EmbeddedLyrics.java` parses ID3v2 USLT/SYLT v2.2–2.4 incl. UTF-16/unsync, FLAC Vorbis `LYRICS`/`UNSYNCEDLYRICS`, MP4 `©lyr` with moov-at-tail fallback; 16 MB head/tail caps) → sidecar `.lrc` (kept for URIs that can express it) → **LRCLIB** online lookup (`api/get` then `api/search`, 10 s timeout, no key). Synced text renders with `parseLyrics`; plain text gets an even spread across the track (`pseudoTimedLines`). Fetched/embedded lyrics persist to `metadata.lyrics` so repeats are offline. `loadLyrics` guards the track-change race. Unit-tested (10 tests in `services/__tests__/lyrics.test.ts`); `EmbeddedLyrics.java` compile-checked in CI, DEVICE-UNVERIFIED.
- **Full verification sweep (2026-11-20, 4 parallel audits of every module + JS↔native plugin parity):** plugin parity clean (all 10 plugins' methods, event payloads, manifest, registration match). Fixed: **CRITICAL — in-app reminder banner Dismiss/Open never called `getPlatform().alarm.stop()`, so the alarm rang up to 10 minutes after dismissal** (now stopped in both handlers); PhotoViewer shows "Delete from device" only for `content://media/` files on Android and hides "Move to OG Trash" for already-trashed photos; edit menu items disabled while the bitmap failed to load; MediaActionsSheet/RenameDialog/VideoTrimSheet/Movies delete dialog/NoteRow destroy dialog now register `useBackClose` (Back closed the layer beneath them); web repeat-one resumes after rewind (stalled before); seek input disabled while duration unknown; "Up next" count subscribed reactively; queue X hidden on the playing row; MusicModule long-press flag reset on mouse press; Files selection bar counts/acts on the same visible subset; `StorageSection.emptyTrash` and Movies `deleteOrganization` surface storage errors instead of unhandled rejections; `useNotes.createNote` catches failures and all callers handle null. Known observations (deliberate, not fixed): Movies delete is hard-delete only (no OG Trash option yet); `buildAttentionInbox`/`planHiddenScan`/`shareTextFor` are exercised by tests only; Projects is a read-only aggregation, not CRUD.
- `npm run build` — `tsc -b && vite build` green. Main chunk ~700 kB (gzip ~198 kB); DocumentReader + pdfjs load as a lazy ~350 kB chunk only when a PDF is opened. The two INEFFECTIVE_DYNAMIC_IMPORT warnings are gone (capacitor media-player and device-scanner imports are static now, matching how they are used elsewhere).
- `npx cap sync android` — finishes; web assets copied to `android/app/src/main/assets/public`.
- GitHub Actions CI green on `main` through commit `417e90f` (lint + test + build + Android compile).
- Still unverified: on-device discovery, playback, delete-confirmation flows, and the Android alarm service behaviour (no SDK/emulator in this environment).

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
