# oG Mobile Power Roadmap — Music, Movies & Alarms

The goal: take simple things and make them powerful. Baseline first, then the power features, then the "wow" ones. Every wave is built one at a time (owner's rule), verified with `npm run lint && npm run test:run && npm run build`, and documented honestly (what is device-unverified).

## Baseline audit (what exists today)

- Music/Movies modules with artwork, user organizations (spaces/collections/categories), detail dialogs, resume progress, native Media3 playback through a full-screen `NativeMediaPlayerActivity` (`content://` URIs).
- Sharing, search, vault, notes (backgrounds, attachments, voice notes, in-app reminders), scanning/discovery, hidden files, duplicate review.
- Native playback surface is thin: open(uri) + position events only. No controls API, no track-change events, no MediaSession, no queue.

## P0 — basics that must exist before anything fancy

Music: sort options (title/artist/date added/duration), album -> songs list drill-in, artist view, filter chips by genre/decade, empty states, bulk select (add to organization/delete/ringtone-free).
Movies: watched state (90% threshold) with watched chips + progress bars, mark watched/unwatched, bulk actions, sort/filter, series/season/episode grouping from metadata when present.
Both: long-press quick actions (Play next, Add to organization, Share), pull-to-refresh rescan, consistent empty/loading skeletons.

## P1 — power features (the wow)

Prerequisite wave N0 (native): extend `NativeMediaPlayerPlugin`/`MediaPlaybackEventHub` with play/pause/next/previous/seek/setSpeed/actions, plus track-completed and playlist-item-changed events; add a `MediaSession` so lock screen + notification transport controls work (no UI yet). Ownership: android native files + `src/platform/capacitor/mediaPlayer.ts`.

Music:
- Global now-playing dock, persistent across every tab, driven by the position hub; tap expands a fullscreen ambient player (blurred artwork backdrop, big seek bar, times, skip back/forward 15s).
- Queue sheet: Play Next / Play Later, drag or swipe reorder, persisted while the app lives; Up Next list; smart shuffle (avoid same-artist repeats); repeat off/all/one.
- Sleep timer (15/30/45/60 min or end-of-track) shown in the dock with countdown.
- Lyrics: embedded USLT/SYLT/LRC tags + sidecar `.lrc` auto-match; line-by-line karaoke highlight synced to position; tap-a-line to seek. LRCLIB lookup stays opt-in.
- Track info sheet for nerds: codec, bitrate, sample rate, channels, duration; Lossless/Hi-Res badges on grids.
- Smart playlists from reusable rules (Recently added, Most played, Never played, By decade/genre).
Movies:
- Continue-watching rail on Home (cross-module), resume shelves first, Up Next episode for series.
- Subtitle + audio track selection (native must expose tracks), external `.srt/.vtt/.ass` sidecars auto-matched, per-item sync offset, font size.
- Gestures on the player surface: double-tap sides to seek, horizontal swipe scrub, vertical left = brightness, right = volume (native activity overlay; fall back to buttons honestly).
- Stats overlay toggle (codec/resolution/bitrate/fps) — one tap for the nerds.
- Parental lock on collections, reusing the vault passphrase flow.

Cross-cutting "unbelievable" bits:
- Lock screen + BT/headphone media controls via MediaSession (from N0) — instantly feels premium.
- Alarm sound from any library song: reminder editor gains "Sound: choose from music", listing audio items; the alarm plays that exact URI.
- Volume-boost alarm: escalating STREAM_ALARM tone, audio-focus grab, full-screen turn-off page (Turn off / Snooze 10m), auto-stop timeout, volume restored after.
- Home-screen widget: now playing + next reminder (native AppWidget, later phase).
- Everything offline/local-first; online enrichment (LRCLIB, artwork) strictly opt-in.

## Wave order (one at a time)

1. E1 native notifications (running) — closed-app reminders, snooze/dismiss, boot restore.
2. E2 volume-boost alarm service + full-screen alarm page + alarm-from-library picker.
3. N0 playback control surface + MediaSession lock-screen controls. **DONE 2026-11-14**: native `toggle/play/pause/seekTo/setSpeed` commands + `position`/`state`/`action` events; TS facade with clamping; `usePlayerStore` queue/repeat/shuffle/sleep-timer; MediaSessionCompat lock-screen/BT transport controls (`MediaSessionHolder`, androidx.media dep) with next/previous actions bridged back into the TS queue.
4. Dock + fullscreen player + queue + sleep timer (music). **DONE 2026-11-14**: persistent dock + fullscreen ambient player (seek, ±15s, speed cycle, shuffle/repeat, sleep timer with countdown, Up Next queue sheet) in `PlayerSurface`; playback position auto-saves to library items every 10s while playing.
5. Lyrics + track info + smart playlists (music). **DONE 2026-11-14**: LRC sidecar parser (`services/lyrics.ts`) with synced highlight in the player, Lossless/Hi-Res badges (`services/trackQuality.ts`), smart playlists (`services/smartPlaylists.ts` + filter chips).
6. Movies: subtitles/tracks/gestures/stats/episodes/watched. **DONE 2026-11-14**: watched toggle, stats line, series grouping, Home continue-watching rail, resume; gesture layer (double-tap zones ±10s/toggle, horizontal scrub, left brightness / right volume), embedded audio/text track listing + selection via Tracks API. External `.srt` sidecar rendering remains the only unshipped piece.
7. Widget + remaining polish. **DONE 2026-11-14**: home-screen now-playing widget (`NowPlayingWidgetProvider` + RemoteViews, refreshes on playback updates, opens app on tap).

Each wave: strict file ownership, frozen contracts list, lean rules verbatim, verification commands, honest device-verification notes.
