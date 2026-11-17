/** Persisted once the first-ever onboarding/unlock completes. Its absence
 *  means this is the very first run, when we must not claim the user is "back". */
export const HAS_LAUNCHED_KEY = 'og.hasLaunched';

/** How long the greeting stays up before it fades away on its own. */
export const AUTO_DISMISS_MS = 6500;

export function hasLaunchedBefore(): boolean {
  try {
    return localStorage.getItem(HAS_LAUNCHED_KEY) === '1';
  } catch {
    return false;
  }
}

export function markLaunched(): void {
  try {
    localStorage.setItem(HAS_LAUNCHED_KEY, '1');
  } catch {
    // Storage can be unavailable (private mode / hardened webview). The
    // greeting is non-essential, so failing to persist is safe to ignore.
  }
}

/** "Good morning", "Good afternoon" or "Good evening" for the given time. */
export function getGreeting(now: Date = new Date()): string {
  const hour = now.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}
