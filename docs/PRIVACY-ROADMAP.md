# OG Privacy Lockdown Roadmap

Goal: no data collection by ANY app, through any path — and visible proof inside OG. Local-first is the baseline; this adds active defenses.

## P0 — immediate lockdown (settings toggles)

- **Screenshot / screen-recording block**: a Settings toggle flips Android's FLAG_SECURE on every OG window (blocks screenshots, screen recording, and the recents preview thumbnail). Applied at cold start and live on toggle. Windows/PC: honest no-op.
- **Private lock-screen notifications**: notification visibility set to SECRET on the reminder/alarm channels when the toggle is on — no title/body leakage over the lock screen.
- **Clipboard auto-clear**: sensitive fields (passphrase inputs, citation/search copies of vault items) copy with a timed auto-clear (default 60s) where the platform allows; honest limits surfaced in Settings.

## P1 — exposure warnings

- **Overlay warning**: detect SYSTEM_ALERT_WINDOW usages by other packages and warn when one appears while OG is in the foreground.
- **USB debugging / developer-mode warning**: banner when ADB is enabled or the device is debuggable-unlocked, since data paths widen there.
- **Accessibility-service warning**: list enabled accessibility services; warn that they can observe screen content.
- **Panic lock**: configurable gesture/button (power-press sequence or lock button in header) that instantly locks the app AND the vault, clears in-memory keys, and (optionally) opens a decoy state. No wipe by default.
- **Recents blanking**: covered by FLAG_SECURE; verify behaviour on device and document.

## P2 — audit & control surfaces

- **Permission audit screen**: every declared Android permission with what OG uses it for, why, and a shortcut to revoke. Everything unused-by-design is already absent (no location/contacts/etc.).
- **Network audit**: prove nothing leaves the device except explicit, opt-in actions — enumerate which code paths touch the network (the Settings update check reads the public GitHub release feed only after a tap; provider APIs and enrichment remain opt-in/off by default); a debug panel listing recent outbound requests, if any (local-only log).
- **Data inventory/export**: list everything stored locally (IndexedDB stores, blobs, SharedPreferences, scheduled notifications), with full export/import.
- **Exact-alarm & special-access transparency**: explain SCHEDULE_EXACT_ALARM / FULL_SCREEN_INTENT usage honestly in Settings.

## P3 — hardening extras

- Auto-lock escalation: stricter auto-lock when biometric fails repeatedly.
- Vault-hiding: absence-based deniability already recommended (no decoy content).
- Optional DNS-less mode? Document rather than build.

## Wave order

1. P0 screenshot toggle + private notifications (clipboard auto-clear deliberately dropped as undeliverable on this platform; honest note kept in Settings copy). **DONE 2026-11-14**.
2. P1 exposure warnings + panic lock. **DONE 2026-11-14**: `PrivacyPlugin.exposureWarnings/listPermissions` + adapters; Settings shows Exposure warnings (ADB, debuggable build, accessibility services, overlays), Permission audit (declared permissions with reasons), Data inventory + JSON export, Panic lock button.
3. P2 audits (permissions/network/data inventory). **DONE 2026-11-14**: permission audit + network audit + data inventory/export cards in Settings (`services/privacyAudit.ts`).
4. P3 hardening extras. **PARTIAL 2026-11-14**: auto-lock escalation after 3+ failed unlock attempts implemented in `useAuthStore`/`App`. Vault-hiding guidance documented; DNS-less mode intentionally documented, not built.

Ownership per wave: android native (new `PrivacyPlugin.java`, MainActivity), `src/platform/**` adapters, `src/store/usePrivacyStore.ts`, Settings UI. Verify with lint/tests/build + cap sync; native behaviour device-flagged.
