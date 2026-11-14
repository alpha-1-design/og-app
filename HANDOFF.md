# OG Handoff

Last updated: 2026-11-13

Status: Android-first app in progress. Full validation re-run 2026-11-14: lint clean, 134/134 tests pass (29 files), `npm run build` green, `npx cap sync android` completes. Vault move-in/move-out workflow added; encryption-at-rest for vault item bodies/blobs is still open.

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
- **Android discovery:** native `DeviceScanner` uses MediaStore for device media and Storage Access Framework (SAF) for folders the user grants. Generic/missing MIME types have extension fallbacks for common audio/video containers; unknown files remain Documents.
- **Hidden files and duplicates:** accessible granted folders can surface dotfiles and `.nomedia` directories. Exact duplicate-photo review groups only matching full SHA-256 hashes, excludes vault items, and includes hidden photos only after opt-in. The user selects removals and keeps at least one photo in each group. Android system confirmation is limited to MediaStore photos on Android 11+; SAF items are not eligible for this delete flow.
- **Storage limits:** discovery is limited by Android permissions, MediaStore visibility, and user-granted SAF folders. It cannot discover every inaccessible or restricted file on the device. Do not request `MANAGE_EXTERNAL_STORAGE` as a shortcut.
- **Local persistence:** the Capacitor database adapter currently delegates to the IndexedDB implementation; do not describe it as a native Room database.
- **Auth and vault:** password-based lock, in-memory session keys, auto-lock, AES-GCM vault service, and a Vault surface (`modules/vault/VaultModule.tsx` — setup/unlock/lock, move items in/out, contents hidden from every other surface including Notes). Entry point: Settings → Privacy → Private vault. Vault item bodies/blobs are flag-isolated but not yet encrypted at rest.

## Validation status (2026-11-14)

- `npm run lint` — clean.
- `npm run test:run` — 134/134 tests across 29 files.
- `npm run build` — `tsc -b && vite build` green.
- `npx cap sync android` — finishes; web assets copied to `android/app/src/main/assets/public`.
- Fixed during validation: clock-dependent daily-note test (now passes an explicit key), implicit `any` in two store tests, WebCrypto `Uint8Array` generic typing in `services/auth/crypto.ts`, zustand curried creators for the auth/vault stores, and a notes data-source leak that showed vault-flagged notes.
- Still unverified: on-device discovery, playback, delete-confirmation flows, and the Android Gradle compile.

## Remaining work, in priority order

1. Run the full validation commands above; resolve regressions and sync Android assets.
2. Verify Android discovery, hidden-file visibility, duplicate hashing, and system-confirmed deletion on a device. Preserve the SAF/MediaStore limits documented above.
3. Feature batch: sharing, backgrounds, attachments/voice notes, in-app reminders all done (163/163 tests). E1 done + verified: closed-app Android notifications via `@capacitor/local-notifications` (exact alarms while closed, Snooze 10m/Dismiss, POST_NOTIFICATIONS flow, `ReminderBootReceiver` + `ReminderStorePlugin` reboot restore). E2 done + verified on the JS side: volume-boost alarm — `AlarmService.java` (escalating STREAM_ALARM 0→max over 15s, swell cycle, 10-min auto-stop, volume save/restore, wake lock + foreground service), `AlarmActivity` full-screen turn-off page, Trigger/Boot receivers, any library song as ringtone (`metadata.alarmSoundUri`, "Sound" row in the reminder popover), tested escalation/pattern helpers (`services/alarmTone.ts`). Java/manifest/service behaviour is DEVICE-UNVERIFIED (no SDK/emulator here).
4. Encrypt vault item bodies/blobs at rest with the vault key (flag isolation works today); finish any remaining Files/search/storage-insight UX.
5. Defer desktop/Tauri until mobile is comprehensive; the Tauri adapter remains a stub.
6. Consider LAN sync and on-device AI only after the mobile foundation is complete, following the implementation plan.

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
