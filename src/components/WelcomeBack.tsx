import { useEffect, useState } from 'react';
import { useBackClose } from '../services/backNavigation';
import { getPlatform } from '../platform/runtime';

/**
 * Shown when the user returns after being away for a while: "Welcome back",
 * how long they were gone and a nudge that playback picked up where it left
 * off. Short app switches stay quiet — only absences past WELCOME_BACK_AFTER
 * get the greeting.
 */
const WELCOME_BACK_AFTER_MS = 4 * 60_000;

export function WelcomeBack() {
  const [awayMs, setAwayMs] = useState<number | null>(null);

  useEffect(() => {
    let backgroundedAt: number | null = null;
    let cancelled = false;
    let unlisten: (() => void) | null = null;

    const show = (now: number) => {
      if (backgroundedAt === null) return;
      const away = now - backgroundedAt;
      backgroundedAt = null;
      if (away >= WELCOME_BACK_AFTER_MS) setAwayMs(away);
    };

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        backgroundedAt = Date.now();
      } else {
        show(Date.now());
      }
    };

    if (getPlatform().kind === 'capacitor') {
      void import('../platform/capacitor/appEvents')
        .then(async ({ appEvents }) => {
          if (cancelled) return;
          const handle = await appEvents.addListener('appStateChange', (event) => {
            if (!event.isActive) {
              backgroundedAt = Date.now();
            } else {
              show(Date.now());
            }
          });
          unlisten = () => void handle.remove();
        })
        .catch(() => undefined);
    } else {
      document.addEventListener('visibilitychange', onVisibility);
      unlisten = () => document.removeEventListener('visibilitychange', onVisibility);
    }

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, []);

  useBackClose(() => setAwayMs(null), awayMs !== null);

  if (awayMs === null) return null;

  const minutes = Math.round(awayMs / 60_000);
  const awayLabel = minutes >= 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : `${minutes} min`;

  return (
    <div
      className="fixed inset-0 z-[95] grid place-items-center bg-[var(--scrim)] p-6"
      role="presentation"
      onClick={() => setAwayMs(null)}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label="Welcome back"
        onClick={(event) => event.stopPropagation()}
        className="w-full max-w-xs rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-6 text-center shadow-[var(--og-shadow)]"
      >
        <p className="text-2xl font-semibold tracking-tight">Welcome back</p>
        <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
          You were away for {awayLabel}. Your library, notes and anything playing are right where you left them.
        </p>
        <button
          type="button"
          onClick={() => setAwayMs(null)}
          className="og-glass-sheen mt-5 min-h-11 w-full rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--accent-ink)]"
        >
          Continue
        </button>
      </section>
    </div>
  );
}
