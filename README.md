# OG

Local-first personal library: notes, files, music, movies, photos and documents in one private index. Phone first, desktop later, LAN sync, no cloud, no telemetry.

Current version: `0.2.0`. Settings → About shows the build channel and version; Settings → Updates checks GitHub releases only when you tap it. OG is not on F-Droid yet — when it is, that layer gets added back deliberately.

Plan: `../gia-app/docs/research/09-implementation-plan.md`

```bash
npm install
npm run dev        # Vite dev server
npm run test:run   # vitest one-shot
npm run lint       # eslint .
npm run build      # tsc -b && vite build
```
