import { beforeEach, describe, expect, it } from 'vitest';
import {
  PASSPHRASE_MAX_DELAY_MS,
  backoffDelayMs,
  clearPassphraseThrottle,
  getPassphraseUnlockThrottle,
  recordFailedPassphraseUnlock,
  remainingWaitMs,
} from '../auth/throttle';

beforeEach(() => {
  localStorage.clear();
});

describe('passphrase backoff curve', () => {
  it('grows exponentially then caps at 30s', () => {
    expect(backoffDelayMs(0)).toBe(0);
    expect([1, 2, 3, 4, 5, 6, 7, 99].map(backoffDelayMs)).toEqual([
      1_000, 2_000, 4_000, 8_000, 16_000, PASSPHRASE_MAX_DELAY_MS, PASSPHRASE_MAX_DELAY_MS, PASSPHRASE_MAX_DELAY_MS,
    ]);
  });

  it('computes remaining wait from a timestamp', () => {
    expect(remainingWaitMs(1_000, 500)).toBe(500);
    expect(remainingWaitMs(1_000, 1_000)).toBe(0);
    expect(remainingWaitMs(1_000, 2_000)).toBe(0);
  });
});

describe('persisted passphrase throttle', () => {
  it('counts attempts and survives reads with a next-allowed timestamp', () => {
    const now = 1_000_000;
    expect(recordFailedPassphraseUnlock(now)).toBe(1_000);
    expect(recordFailedPassphraseUnlock(now + 1_000)).toBe(2_000);

    const snapshot = getPassphraseUnlockThrottle(now + 1_000);
    expect(snapshot.attempts).toBe(2);
    expect(snapshot.nextAllowedAt).toBe(now + 3_000);
    expect(snapshot.remainingMs).toBe(2_000);

    // After the window elapses the wait is zero but the count is retained.
    expect(getPassphraseUnlockThrottle(now + 100_000).remainingMs).toBe(0);
    expect(getPassphraseUnlockThrottle(now + 100_000).attempts).toBe(2);
  });

  it('clears both count and timestamp', () => {
    recordFailedPassphraseUnlock(1_000);
    expect(getPassphraseUnlockThrottle(1_000).attempts).toBe(1);
    clearPassphraseThrottle();
    expect(getPassphraseUnlockThrottle(1_000)).toEqual({ attempts: 0, nextAllowedAt: 0, remainingMs: 0 });
  });

  it('caps the attempt count and delay', () => {
    for (let i = 0; i < 200; i += 1) recordFailedPassphraseUnlock(i * 10);
    const snapshot = getPassphraseUnlockThrottle(0);
    expect(snapshot.attempts).toBe(99);
    expect(backoffDelayMs(snapshot.attempts)).toBe(PASSPHRASE_MAX_DELAY_MS);
  });
});
