import { beforeEach, describe, expect, it } from 'vitest';
import { getVaultKey, useVaultStore } from '../useVaultStore';
import { useAuthStore } from '../useAuthStore';
import { isLockEnabled } from '../../services/auth/authService';
import { clearPassphraseThrottle } from '../../services/auth/throttle';

const PASS = 'correct horse battery';

beforeEach(() => {
  localStorage.clear();
  clearPassphraseThrottle();
  useVaultStore.getState().lock();
  useAuthStore.getState().logout();
  // Store state survives between tests; restore the default (locked) app gate.
  useAuthStore.setState({ lockEnabled: true });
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

describe('useAuthStore app-lock toggle', () => {
  it('disables the lock only after verifying the current passphrase', async () => {
    await useAuthStore.getState().setCredentials(PASS);
    expect(useAuthStore.getState().lockEnabled).toBe(true);

    expect(await useAuthStore.getState().setLockEnabled(false, 'wrong password')).toBe(false);
    expect(useAuthStore.getState().lockEnabled).toBe(true);

    expect(await useAuthStore.getState().setLockEnabled(false, PASS)).toBe(true);
    expect(useAuthStore.getState().lockEnabled).toBe(false);
    expect(isLockEnabled()).toBe(false);
  });

  it('refuses to disable without a passphrase', async () => {
    await useAuthStore.getState().setCredentials(PASS);
    expect(await useAuthStore.getState().setLockEnabled(false)).toBe(false);
    expect(useAuthStore.getState().lockEnabled).toBe(true);
  });

  it('keeps the library open when the lock is off and clears vault keys on lock-now', async () => {
    await useAuthStore.getState().setCredentials(PASS);
    await useAuthStore.getState().setLockEnabled(false, PASS);
    await useVaultStore.getState().setup(PASS);
    expect(getVaultKey()).not.toBeNull();

    useAuthStore.getState().logout();

    expect(getVaultKey()).toBeNull();
    expect(useVaultStore.getState().unlocked).toBe(false);
    expect(useAuthStore.getState().status).toBe('unlocked');
    expect(useAuthStore.getState().lockEnabled).toBe(false);
  });

  it('re-enables the lock without needing the passphrase', async () => {
    await useAuthStore.getState().setCredentials(PASS);
    await useAuthStore.getState().setLockEnabled(false, PASS);

    expect(await useAuthStore.getState().setLockEnabled(true)).toBe(true);
    expect(useAuthStore.getState().lockEnabled).toBe(true);

    useAuthStore.getState().logout();
    expect(useAuthStore.getState().status).toBe('locked');
  });
});
