const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;

/**
 * Time away that counts as leaving the app. A shorter trip to a system dialog
 * (permission prompt, folder picker, share sheet) should not relock the
 * library, but coming back from another app should.
 */
export const BACKGROUND_LOCK_GRACE_MS = 15_000;

export function startAutoLock(intervalMs: number, isUnlocked: () => boolean, onLock: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** When the WebView first went hidden, or null while it is on screen. */
  let hiddenAt: number | null = null;

  const schedule = () => {
    timer = setTimeout(() => {
      if (isUnlocked()) onLock();
    }, Math.max(0, intervalMs));
  };

  const reset = () => {
    clearTimeout(timer);
    schedule();
  };

  // The idle timer cannot be trusted while Android pauses the WebView, so the
  // return from the background is checked explicitly. Without this the app
  // reopened unlocked after being away for hours.
  const handleVisibility = () => {
    if (document.visibilityState === 'hidden') {
      if (hiddenAt === null) hiddenAt = Date.now();
      return;
    }
    if (hiddenAt === null) return;
    const awayMs = Date.now() - hiddenAt;
    hiddenAt = null;
    if (!isUnlocked()) return;
    if (awayMs >= BACKGROUND_LOCK_GRACE_MS) {
      clearTimeout(timer);
      onLock();
      return;
    }
    reset();
  };

  for (const event of ACTIVITY_EVENTS) window.addEventListener(event, reset, { passive: true });
  document.addEventListener('visibilitychange', handleVisibility);
  schedule();

  return () => {
    clearTimeout(timer);
    for (const event of ACTIVITY_EVENTS) window.removeEventListener(event, reset);
    document.removeEventListener('visibilitychange', handleVisibility);
  };
}
