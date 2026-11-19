import { beforeEach, describe, expect, it } from 'vitest';
import { getVaultKey, useVaultStore } from '../useVaultStore';
import { useAuthStore } from '../useAuthStore';
import { clearPassphraseThrottle } from '../../services/auth/throttle';

const PASS = 'correct horse battery';

beforeEach(() => {
  localStorage.clear();
  clearPassphraseThrottle();
  useVaultStore.getState().lock();
  useAuthStore.getState().logout();
});

describe('useAuthStore logout', () => {
  it('clears the vault key so it cannot survive logout', async () => {
    await useVaultStore.getState().setup(PASS);
    expect(getVaultKey()).not.toBeNull();
    expect(useVaultStore.getState().unlocked).toBe(true);

    useAuthStore.getState().logout();

    expect(getVaultKey()).toBeNull();
    expect(useVaultStore.getState().unlocked).toBe(false);
    expect(useAuthStore.getState().status).toBe('locked');
  });
});

describe('useAuthStore passphrase throttling', () => {
  it('refuses attempts during backoff and resets on success', async () => {
    await useAuthStore.getState().setCredentials(PASS);
    useAuthStore.getState().logout();

    expect(await useAuthStore.getState().unlockWithPassword('wrong password')).toBe(false);
    expect(useAuthStore.getState().passphraseRetryAfterMs).toBeGreaterThan(0);

    // Even the correct passphrase is refused while throttled.
    expect(await useAuthStore.getState().unlockWithPassword(PASS)).toBe(false);

    clearPassphraseThrottle();
    expect(await useAuthStore.getState().unlockWithPassword(PASS)).toBe(true);
    expect(useAuthStore.getState().passphraseRetryAfterMs).toBe(0);
    expect(useAuthStore.getState().status).toBe('unlocked');
  });

  it('exposes a live remaining-wait snapshot', () => {
    expect(useAuthStore.getState().refreshUnlockThrottle()).toBe(0);
    expect(useAuthStore.getState().passphraseRetryAfterMs).toBe(0);
  });
});

describe('useAuthStore first-run setup', () => {
  it('opens the library when the user skips biometrics', async () => {
    const result = await useAuthStore.getState().completeSetup(PASS, false);

    expect(result).toEqual({ ok: true, biometricsEnabled: false });
    expect(useAuthStore.getState().status).toBe('unlocked');
    expect(useAuthStore.getState().biometricEnabled).toBe(false);
  });

  it('keeps setup open when the fingerprint prompt is not confirmed', async () => {
    const result = await useAuthStore.getState().completeSetup(PASS, true);

    expect(result.ok).toBe(false);
    expect(useAuthStore.getState().status).toBe('locked');
    expect(useAuthStore.getState().hasCredentials).toBe(false);
  });
});
