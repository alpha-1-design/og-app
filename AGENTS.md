# AGENTS.md — read this before changing OG

OG is a local-first Android app (with a web build) that replaces a file manager,
gallery, music player, video player and document reader in one private library.
Nothing leaves the device: no account, no cloud, no telemetry.

Stack: React 19 + TypeScript (strict) + Vite 8 + Tailwind v4 + Zustand, wrapped by
Capacitor 8. Native Kotlin-free Java plugins live in `android/app/src/main/java/com/og/library/`.

## Commands

```bash
npm ci                 # install exactly what package-lock.json says
npm run dev            # Vite dev server
npx tsc -b --noEmit    # types
npm run lint           # eslint .
npm run test:run       # vitest (jsdom)
npm run build          # tsc -b && vite build
npx cap sync android   # after adding/changing a Capacitor plugin
```

Run `tsc`, `lint`, `test:run` and `build` before claiming a change works. There is
no Android SDK in the cloud workspace: Java changes are compile-checked by CI in
`.github/workflows/build-apk.yml`. Say "device-unverified" when that is the case.

## Where things live

| Area | Path |
| --- | --- |
| Shell, navigation, global overlays | `src/components/Shell.tsx`, `src/config/appModules.tsx` |
| Files (grid, details, selection, readers) | `src/modules/files/` |
| Music / Movies | `src/modules/music/`, `src/modules/movies/` |
| Notes | `src/modules/notes/` |
| Document reader (pdfjs, lazy chunk) | `src/modules/documents/` |
| Settings (Privacy, Storage, About, Legal) | `src/components/settings/` |
| Pure services (lyrics, search, discovery, trash…) | `src/services/` |
| Platform bridges | `src/platform/capacitor/`, `src/platform/web/` |
| Zustand stores | `src/store/` |
| Android plugins, services, activities | `android/app/src/main/java/com/og/library/` |
| Handoff log and roadmaps | `HANDOFF.md`, `docs/*.md` |

`HANDOFF.md` records what was built and what is verified. `docs/DOCUMENTS-ROADMAP.md`,
`docs/POWER-ROADMAP.md` and `docs/PRIVACY-ROADMAP.md` hold the long-range plans.
Read the relevant one before starting a feature; append to `HANDOFF.md` when you
finish something a tester reported.

## Product decisions that must not be "cleaned up"

These were chosen deliberately after user reports. Reverting them is a regression,
even if the old behaviour looks tidier in code.

1. **The name is OG**, uppercase, everywhere (title bar, About, notifications).
2. **Full file access is a feature, not an over-reach.** Files requests Android's
   "All files access" (`MANAGE_EXTERNAL_STORAGE`) so documents, ebooks and app
   folders are indexable, plus SAF grants for anything else. Do not remove the
   permission flow or downgrade it to media-only.
3. **Files filters are one horizontally scrollable row.** "All, Photos, Videos,
   Audio, Documents, Archives, Folders, Hidden, Duplicates, OG Trash" must not
   wrap onto three lines: on a phone that pushes the list halfway down the screen.
   Keep `overflow-x-auto` + `flex w-max`, not `flex-wrap`.
4. **Long lists have a scroll rail.** Native scrollbars are hidden globally
   (`src/styles/globals.css`), so `ScrollRail` (`src/components/ScrollRail.tsx`)
   provides a draggable overlay scrollbar on Files, Music and Movies. Keep it
   wired to the element that actually scrolls.
5. **Files opens with a uniform gallery grid** (square cells, name + size badge),
   with selection, select-all, multi-share and OG Trash. Do not collapse it back
   to icon rows.
6. **Voice notes are not music.** WhatsApp/Telegram `PTT-*` files and audio inside
   chat folders are filtered out of Songs by `services/voiceNotes.ts` and shown in
   their own "Voice notes" view.
7. **The reader fits the whole PDF page by default**; width-fit is an option.
   Page turns follow the finger, zoomed pages pan before they turn, and Back
   closes the reader instead of leaving the app (`useBackClose`).
8. **Lyrics never show soup.** Resolution order is stored → embedded tags →
   `.lrc` sidecar → LRCLIB. Payloads that do not look like language are rejected
   (`services/lyrics.ts`: `looksLikeBinaryText`, `looksLikeScrambledLyrics`), and
   the native tag reader decodes UTF-16/UTF-8/GBK honestly
   (`EmbeddedLyrics.java`). If you add a source, pass it through `usableLyricsText`.
9. **There is no F-Droid layer yet.** OG is not published there. Do not advertise
   an F-Droid listing, link, or install channel in Settings. Store installs are
   treated as store builds; when OG does ship on F-Droid, that layer is added back
   intentionally.
10. **Legal text lives in the app**, offline, at Settings → About → Legal
    (`components/settings/LegalPage.tsx`). Keep Terms and Privacy readable without
    a browser and keep them true to the code.
11. **Crashes are recoverable and reportable.** `ErrorBoundary` catches render
    errors, `services/crashCapture.ts` stores window errors, and
    `NativeCrashHandler.java` stores native crashes. Settings → About → Report an
    issue emails the diagnostics file. Do not remove a panel without keeping its
    crash path.

## Engineering conventions

- Keep changes local and typed. No `any`, no non-null assertions for data that can
  actually be missing, no dependency additions without asking.
- Small pure helpers in `src/services/*` with a `__tests__` sibling; UI behaviour
  is exercised through React Testing Library in the module's `__tests__` folder.
- Never weaken assertions to make a suite pass, and never hide a failure behind a
  broad `try/catch`. Fix the cause.
- Zustand stores are the source of truth; a store mutation that can fail must
  surface the error to the caller.
- Native code: an exception thrown inside a Capacitor plugin method kills the
  process — wrap risky native reads in `try/catch` and return a safe default.
- Android delete flows: prefer OG Trash (reversible) and keep "delete from device"
  as a separate, clearly labelled destructive action. MediaStore deletions must go
  through Android's own confirmation.
- Persisted metadata changes need a fallback for older items (treat missing fields
  as absent rather than assuming a shape).

## Definition of done

- `npx tsc -b --noEmit`, `npm run lint`, `npm run test:run`, `npm run build` all pass.
- Any Java/manifest change compiles in CI (Android job).
- The change is described in `HANDOFF.md` if it came from tester feedback.
- Anything you could not verify on a device is stated plainly in your report.
