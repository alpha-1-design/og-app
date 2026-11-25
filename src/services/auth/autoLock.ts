const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;

/**
 * Time away that counts as leaving the app. A shorter trip to a system dialog
 * (permission prompt, folder picker, share sheet) should not relock the
 * library, but coming back from another app should.
 */
export const BACKGROUND_LOCK_GRACE_MS = 15_000;

/**
 * Upper bound for a round-trip through a trusted Android system surface. Long
 * enough for a slow browse through the folder picker; short enough that a
 * callback lost to an activity kill cannot keep the lock off for the session.
 */
export const SYSTEM_TRIP_MAX_MS = 10 * 60_000;

/** Deadline until which a system round-trip suppresses locking, or null. */
let tripDeadline: number | null = null;

/**
 * Marks the start of a trusted system round-trip (folder picker, Android's
 * delete confirmation, a biometric prompt). While it runs the WebView counts
 * as "hidden", so without this the return from a slow picker locked the app
 * and orphaned whatever the user had just picked. Returns the function that
 * ends the trip; call it when the system call settles. Trips also expire on
 * their own so a callback that never arrives cannot disable locking forever.
 */
export function beginSystemTrip(maxMs = SYSTEM_TRIP_MAX_MS): () => void {
  tripDeadline = Date.now() + maxMs;
  return () => {
    tripDeadline = null;
  };
}

function tripActive(): boolean {
  return tripDeadline !== null && Date.now() < tripDeadline;
}

/**
 * OG's own screens hide the WebView exactly like another app does. The native
 * video player is a separate Android activity, so watching a film for longer
 * than the background grace looked like leaving OG and returning — the library
 * locked with a fingerprint prompt after a few seconds of video. A trusted
 * absence marks an absence OG itself caused: no lock on the way back, and the
 * idle timer stands down while it is open.
 */
let trustedAbsences = 0;
/** Set when the own screen closes while the WebView has not reported visible yet. */
let trustedReturnPending = false;

/** Marks the start of an absence caused by one of OG's own screens; returns the ender. */
export function beginTrustedAbsence(): () => void {
  trustedAbsences += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    // The activity result can arrive before the WebView turns visible again.
    // Releasing here would hand the return to the normal grace rules and lock
    // the library, so the release waits for the first visible frame instead.
    if (document.visibilityState === 'hidden') {
      trustedReturnPending = true;
      return;
    }
    trustedAbsences = Math.max(0, trustedAbsences - 1);
  };
}

function ownScreenActive(): boolean {
  return trustedAbsences > 0 || trustedReturnPending;
}

export function startAutoLock(intervalMs: number, isUnlocked: () => boolean, onLock: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** When the WebView first went hidden, or null while it is on screen. */
  let hiddenAt: number | null = null;

  const schedule = () => {
    timer = setTimeout(() => {
      if (tripActive() || ownScreenActive()) {
        reset();
        return;
      }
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
    if (trustedReturnPending) {
      trustedReturnPending = false;
      trustedAbsences = Math.max(0, trustedAbsences - 1);
      reset();
      return;
    }
    // The absence was OG's own screen (a video still open, or a release that
    // has not landed yet): coming back from it is not leaving the app.
    if (ownScreenActive()) {
      reset();
      return;
    }
    if (!isUnlocked()) return;
    if (tripActive()) {
      reset();
      return;
    }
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
