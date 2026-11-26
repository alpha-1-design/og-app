# Contributing to OG

Thanks for helping make OG calmer and more useful. OG is a **local-first**  
library: nothing is uploaded, there is no account, and privacy fixes are never  
"just a nice-to-have". Please keep that promise intact.

Before you change anything, read [`AGENTS.md`](AGENTS.md). It records the  
product decisions that must not be reverted (the one-row Files filters, the  
gallery grid, voice-note separation, offline legal text, the no-F-Droid rule,  
and more).

## Quick start

```bash
npm ci                  # install exactly what package-lock.json says
npm run dev             # Vite dev server on port 3100
npx tsc -b --noEmit     # types
npm run lint            # eslint .
npm run test:run        # Vitest, one shot
npm run build           # tsc -b && vite build
npx cap sync android    # only after changing native plugins
```

Open `android/` in Android Studio to run on a phone. The cloud workspace has no  
Android SDK; CI compiles Java in `.github/workflows/ci.yml` and assembles a  
debug APK in `.github/workflows/build-apk.yml`.

## Before you open a pull request

- [ ] `npx tsc -b --noEmit`, `npm run lint`, `npm run test:run` and `npm run build` pass.
- [ ] Any Java/manifest change compiles in the Android CI job.
- [ ] New pure helpers live in `src/services/*` with a `__tests__` sibling; UI behaviour is tested with React Testing Library.
- [ ] Existing assertions were not weakened to make a suite pass.
- [ ] Mobile layout was checked at **360 × 800** and a wider phone viewport.
- [ ] Any change from tester feedback is appended to `HANDOFF.md`.
- [ ] Anything not verified on a real device is stated plainly in the PR.

Use a short, imperative PR title (`fix(music): keep queue edits gapless`) and  
explain **why** in the body. Link the issue when there is one. Keep changes  
focused: a privacy fix, a UI polish and a native change belong in separate PRs.

## Reporting bugs

Use the issue forms in `.github/ISSUE_TEMPLATE/`. For crashes, prefer  
**Settings → About → Report an issue** in the app: it attaches diagnostics that  
stay on the device until you choose to send them.

**Never paste private library contents, file paths you do not control, or raw  
crash archives into a public issue.** Redact titles, people and locations. If a  
bug is security-sensitive, follow [`SECURITY.md`](SECURITY.md) instead.

A useful bug report includes:

- OG version and build channel (Settings → About)
- Phone make/model and Android version
- Exact steps to reproduce and what you expected
- Whether the file came from device storage, a share sheet or OG's own notes
- What you already tried

## Feature ideas

Open a feature request before writing code for anything large. Say which module  
it touches, what problem it solves, whether it needs a native permission, and  
whether it changes the offline/private promise. Small copy fixes can go straight  
to a PR.

## Engineering conventions

- TypeScript strict; no `any`, no non-null assertions for data that can be absent.
- Zustand stores are the source of truth. Surface store failures to the caller.
- Keep risky native reads inside `try/catch` inside the plugin; a thrown Java  
  exception kills the process.
- Prefer reversible OG Trash over direct deletion; keep "delete from device"  
  separate and clearly labelled.
- Persisted metadata must tolerate older items with missing fields.
- Animate with transform/opacity on existing tokens and ship reduced-motion.

## Regenerating docs media

```bash
npm run build
py -3.12 ci/capture-docs.py
py -3.12 docs/media/make-icon-assets.py
py -3.12 docs/media/make-explainer.py --ffmpeg /path/to/ffmpeg
```

Screenshots must come from the real app at 360 × 800; do not stretch them.

## Code of conduct

Be direct, kind and assume good intent. See [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md).

OG is built by [Alpha1 Studio](https://alpha1studio.vercel.app/).
