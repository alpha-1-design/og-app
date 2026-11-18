import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { AUTO_DISMISS_MS, getGreeting, hasLaunchedBefore } from '../services/welcomeBackState';

/** How often the time-of-day wording is re-derived while the card is shown. */
const GREETING_REFRESH_MS = 60_000;

/**
 * A brief, trust-building greeting for returning users. Rendered on the lock
 * screen only when a previous launch has completed onboarding/unlock. This is
 * the *only* greeting on the surface — the lock heading is a neutral status
 * line — so the two never stack. Fades in via a `motion-safe` token keyframe
 * and is both auto-dismissing and manually dismissible.
 */
export function WelcomeBack({ displayName }: { displayName?: string }) {
  const [visible, setVisible] = useState(() => hasLaunchedBefore());
  // A lock screen can stay open for hours or be backgrounded across a time
  // boundary. Re-derive the greeting from the device clock on display instead
  // of freezing the hour this component happened to mount at.
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    if (!visible) return;
    const refresh = () => setNow(new Date());
    const timer = window.setInterval(refresh, GREETING_REFRESH_MS);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    const timer = window.setTimeout(() => setVisible(false), AUTO_DISMISS_MS);
    return () => window.clearTimeout(timer);
  }, [visible]);

  if (!visible) return null;

  const name = displayName?.trim();
  const message = `${getGreeting(now)}, welcome back${name ? `, ${name}` : ''}.`;

  return (
    <div
      role="status"
      className="mt-5 flex w-full items-start gap-2 rounded-2xl border border-[var(--border)] bg-[var(--accent-soft)] px-3.5 py-3 text-left text-sm font-medium text-[var(--text)] motion-safe:animate-[og-fade-in_300ms_ease-out]"
    >
      <span className="min-w-0 flex-1 leading-relaxed">{message}</span>
      <button
        type="button"
        onClick={() => setVisible(false)}
        aria-label="Dismiss welcome message"
        className="-mr-1 -mt-1 flex size-11 shrink-0 items-center justify-center rounded-xl text-[var(--muted)] hover:bg-[var(--hover)]"
      >
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  );
}
