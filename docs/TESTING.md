# Testing OG

OG has three layers of checks. Run them in this order.

## 1. Static and unit checks

```bash
npx tsc -b --noEmit
npm run lint
npm run test:run
npm run build
```

TypeScript is strict. Pure helpers belong in `src/services/*` with a
`__tests__` sibling; React behaviour belongs in the module's `__tests__` folder.
Never weaken an assertion to make a suite pass.

## 2. End-to-end checks

The E2E scripts are Python + Playwright. They run against the built app over a
`file://` URL, so no preview server is needed:

```bash
npm run build
OG_E2E_URL="file:///absolute/path/to/og-app/dist/index.html" py -3.12 ci/e2e-polish.py
```

Available suites:

| Script | Covers |
| --- | --- |
| `ci/e2e-polish.py` | motion, typography, title-bar gestures, player drag |
| `ci/e2e-media.py` | Files, Music, Movies, player and share flows |
| `ci/e2e-new-features.py` | notes, keyboard, voice and newly added behaviour |
| `ci/e2e-full.py` | broad navigation and library smoke checks |
| `ci/e2e-reader.py` | PDF/EPUB/text reader |
| `ci/e2e-security.py` | lock and privacy surfaces |
| `ci/e2e-settings.py` | Settings, About and legal pages |
| `ci/e2e-vault.py` | private vault |

Run them **serially**. Parallel Chrome instances make timing-sensitive checks
such as the note paper-fold animation flaky.

`ci/capture-docs.py` uses the same harness to seed a 27-item sample library and
write the README screenshots and explainer stills at 360 × 800.

## 3. Android checks

There is no Android SDK in the cloud workspace. CI compiles Java in
`.github/workflows/ci.yml` and builds a debug APK in
`.github/workflows/build-apk.yml`:

```bash
npx cap sync android
cd android && ./gradlew :app:compileDebugJavaWithJavac --no-daemon
```

Always install the APK on a physical phone before claiming a device behaviour
works. Prioritise:

- cold launch, unlock and auto-lock (including system dialogs)
- Files scan, permissions, selection and OG Trash
- local audio/video playback, queue edits and backgrounding
- MediaStore deletion confirmation
- biometrics, native alarms and share targets

Say **"device-unverified"** in the PR when a change was only checked in CI.

## Crash reports

Settings → About → Report an issue prepares a local diagnostics file and opens
the email app. For public issues, redact library titles, paths and people; see
[`SECURITY.md`](../SECURITY.md) for private reports.
