import { readJson, writeJson } from './storage';

/**
 * Persisted passphrase-unlock throttle. Lives in localStorage so a reload (or a
 * killed app) cannot be used to reset the backoff and guess offline forever.
 */
export interface UnlockThrottle {
  /** Consecutive failed passphrase attempts. */
  attempts: number;
  /** Epoch ms before which the next passphrase attempt is refused. */
  nextAllowedAt: number;
}

export interface UnlockThrottleSnapshot extends UnlockThrottle {
  /** Milliseconds still to wait (0 means an attempt is allowed now). */
  remainingMs: number;
}

const THROTTLE_KEY = 'og.auth.throttle';
export const PASSPHRASE_BASE_DELAY_MS = 1_000;
export const PASSPHRASE_MAX_DELAY_MS = 30_000;
export const MAX_PASSPHRASE_ATTEMPTS = 99;

/** Pure backoff curve: 1s, 2s, 4s, 8s, 16s, then 30s cap. */
export function backoffDelayMs(failedAttempts: number): number {
  if (failedAttempts <= 0) return 0;
  const exponent = Math.min(failedAttempts - 1, 5);
  return Math.min(PASSPHRASE_MAX_DELAY_MS, PASSPHRASE_BASE_DELAY_MS * 2 ** exponent);
}

export function remainingWaitMs(nextAllowedAt: number, now = Date.now()): number {
  return Math.max(0, nextAllowedAt - now);
}

export function loadPassphraseThrottle(): UnlockThrottle {
  const raw = readJson<Partial<UnlockThrottle> | null>(THROTTLE_KEY);
  if (!raw || typeof raw !== 'object') return { attempts: 0, nextAllowedAt: 0 };
  const attempts =
    typeof raw.attempts === 'number' && Number.isFinite(raw.attempts)
      ? Math.max(0, Math.min(MAX_PASSPHRASE_ATTEMPTS, Math.floor(raw.attempts)))
      : 0;
  const nextAllowedAt =
    typeof raw.nextAllowedAt === 'number' && Number.isFinite(raw.nextAllowedAt) ? raw.nextAllowedAt : 0;
  return { attempts, nextAllowedAt };
}

export function savePassphraseThrottle(throttle: UnlockThrottle): void {
  writeJson(THROTTLE_KEY, throttle);
}

export function clearPassphraseThrottle(): void {
  try {
    localStorage.removeItem(THROTTLE_KEY);
  } catch {
    /* storage unavailable — the in-memory state still resets */
  }
}

/** Returns the delay the caller must now wait (ms). */
export function recordFailedPassphraseUnlock(now = Date.now()): number {
  const previous = loadPassphraseThrottle();
  const attempts = Math.min(MAX_PASSPHRASE_ATTEMPTS, previous.attempts + 1);
  const nextAllowedAt = now + backoffDelayMs(attempts);
  savePassphraseThrottle({ attempts, nextAllowedAt });
  return remainingWaitMs(nextAllowedAt, now);
}

/** Snapshot incl. a live remaining wait — the UI reads this to show the countdown. */
export function getPassphraseUnlockThrottle(now = Date.now()): UnlockThrottleSnapshot {
  const { attempts, nextAllowedAt } = loadPassphraseThrottle();
  return { attempts, nextAllowedAt, remainingMs: remainingWaitMs(nextAllowedAt, now) };
}
