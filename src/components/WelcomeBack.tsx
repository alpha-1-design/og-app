import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { AUTO_DISMISS_MS, getGreeting, hasLaunchedBefore } from '../services/welcomeBackState';

/**
 * A brief, trust-building greeting for returning users. Rendered on the lock
 * screen only when a previous launch has completed onboarding/unlock. Fades in
 * via a `motion-safe` token keyframe (so reduced-motion users see it instantly),
 * and is both auto-dismissing and manually dismissible.
 */
export function WelcomeBack({ displayName }: { displayName?: string }) {
  const [visible, setVisible] = useState(() => hasLaunchedBefore());

  useEffect(() => {
    if (!visible) return;
    const timer = window.setTimeout(() => setVisible(false), AUTO_DISMISS_MS);
    return () => window.clearTimeout(timer);
  }, [visible]);

  if (!visible) return null;

  const name = displayName?.trim();
  const message = `${getGreeting()}, welcome back${name ? `, ${name}` : ''}.`;

  return (
    <div
      role="status"
      className="mx-auto mb-5 flex w-full items-start gap-2 rounded-2xl border border-[var(--border)] bg-[var(--accent-soft)] px-3.5 py-3 text-left text-sm text-[var(--text-2)] motion-safe:animate-[og-fade-in_300ms_ease-out]"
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
