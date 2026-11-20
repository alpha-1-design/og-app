import { create } from 'zustand';
import { platformAdapters } from '../services/auth/adapters';
import {
  createAuthRecord,
  isBiometricUnlockEnabled,
  isLockEnabled,
  loadAuthRecord,
  saveAuthRecord,
  setBiometricUnlockEnabled,
  setLockEnabled as persistLockEnabled,
  verifyPassphrase,
} from '../services/auth/authService';
import {
  clearPassphraseThrottle,
  getPassphraseUnlockThrottle,
  recordFailedPassphraseUnlock,
} from '../services/auth/throttle';
import { useVaultStore } from './useVaultStore';

export type AuthStatus = 'loading' | 'locked' | 'unlocked';

interface AuthState {
  status: AuthStatus;
  hasCredentials: boolean;
  /** False when the user turned the app lock off; the vault passphrase still applies. */
  lockEnabled: boolean;
  failedUnlockAttempts: number;
  biometricEnabled: boolean;
  biometricAvailable: boolean;
  biometricChecked: boolean;
  /** ms remaining before another passphrase attempt is accepted (0 = allowed). */
  passphraseRetryAfterMs: number;
  setCredentials: (password: string) => Promise<void>;
  /**
   * Finishes first-run setup. Biometric enrolment happens *before* the session
   * opens so the prompt is not cut short by Onboarding unmounting.
   */
  completeSetup: (password: string, enableBiometrics: boolean) => Promise<{ ok: boolean; biometricsEnabled: boolean }>;
  unlockWithPassword: (password: string) => Promise<boolean>;
  unlockWithBiometrics: () => Promise<boolean>;
  refreshBiometricAvailability: () => Promise<boolean>;
  setBiometricEnabled: (enabled: boolean) => Promise<boolean>;
  /**
   * Toggles the app lock. Turning it off verifies the current passphrase first
   * so a bystander with the unlocked phone cannot silently disable the gate.
   */
  setLockEnabled: (enabled: boolean, password?: string) => Promise<boolean>;
  registerFailedUnlock: () => void;
  /** Re-reads the persisted throttle and updates passphraseRetryAfterMs; returns the wait in ms. */
  refreshUnlockThrottle: () => number;
  logout: () => void;
}

let sessionKey: CryptoKey | null = null;

export const useAuthStore = create<AuthState>()((set, get) => ({
  status: 'locked',
  hasCredentials: Boolean(loadAuthRecord()),
  lockEnabled: isLockEnabled(),
  failedUnlockAttempts: 0,
  biometricEnabled: isBiometricUnlockEnabled(),
  biometricAvailable: false,
  biometricChecked: false,
  passphraseRetryAfterMs: getPassphraseUnlockThrottle().remainingMs,

  setCredentials: async (password) => {
    const { record, key } = await createAuthRecord(password, platformAdapters.crypto);
    saveAuthRecord(record);
    sessionKey = key;
    clearPassphraseThrottle();
    set({
      status: 'unlocked',
      hasCredentials: true,
      failedUnlockAttempts: 0,
      biometricEnabled: false,
      passphraseRetryAfterMs: 0,
    });
  },

  completeSetup: async (password, enableBiometrics) => {
    let biometricsEnabled = false;
    if (enableBiometrics) {
      const available = await platformAdapters.biometrics.isAvailable().catch(() => false);
      set({ biometricAvailable: available, biometricChecked: true });
      if (!available) return { ok: false, biometricsEnabled: false };
      // Confirm the sensor while onboarding is still on screen. Doing this
      // after the library opens unmounted the prompt and dropped the user into
      // the app without the unlock they asked for.
      const confirmed = await platformAdapters.biometrics.authenticate('Confirm it is you');
      if (!confirmed) return { ok: false, biometricsEnabled: false };
      biometricsEnabled = true;
    }

    const { record, key } = await createAuthRecord(password, platformAdapters.crypto);
    saveAuthRecord(record);
    sessionKey = key;
    clearPassphraseThrottle();
    setBiometricUnlockEnabled(biometricsEnabled);
    set({
      status: 'unlocked',
      hasCredentials: true,
      failedUnlockAttempts: 0,
      biometricEnabled: biometricsEnabled,
      biometricChecked: true,
      passphraseRetryAfterMs: 0,
    });
    return { ok: true, biometricsEnabled };
  },

  unlockWithPassword: async (password) => {
    // Refuse throttled attempts before the expensive PBKDF2 verify.
    const wait = getPassphraseUnlockThrottle().remainingMs;
    if (wait > 0) {
      set({ passphraseRetryAfterMs: wait });
      return false;
    }
    const record = loadAuthRecord();
    if (!record) return false;
    const key = await verifyPassphrase(record, password, platformAdapters.crypto);
    if (!key) {
      const nextWait = recordFailedPassphraseUnlock();
      set({ passphraseRetryAfterMs: nextWait });
      get().registerFailedUnlock();
      return false;
    }
    sessionKey = key;
    clearPassphraseThrottle();
    set({ status: 'unlocked', hasCredentials: true, failedUnlockAttempts: 0, passphraseRetryAfterMs: 0 });
    return true;
  },

  unlockWithBiometrics: async () => {
    if (!get().biometricEnabled) return false;
    if (!(await platformAdapters.biometrics.isAvailable())) {
      set({ biometricAvailable: false, biometricChecked: true });
      return false;
    }
    const confirmed = await platformAdapters.biometrics.authenticate('Unlock your library');
    if (!confirmed) {
      get().registerFailedUnlock();
      return false;
    }
    // Biometric success is a device-owner check: the app opens, and the private
    // vault still asks for its own passphrase. It also clears any passphrase
    // lockout — the verified owner does not need to wait out the backoff.
    sessionKey = null;
    clearPassphraseThrottle();
    set({
      status: 'unlocked',
      hasCredentials: true,
      failedUnlockAttempts: 0,
      passphraseRetryAfterMs: 0,
      biometricAvailable: true,
      biometricChecked: true,
    });
    return true;
  },

  refreshBiometricAvailability: async () => {
    const available = await platformAdapters.biometrics.isAvailable();
    set({ biometricAvailable: available, biometricChecked: true });
    return available;
  },

  setBiometricEnabled: async (enabled) => {
    if (enabled) {
      const available = await platformAdapters.biometrics.isAvailable();
      set({ biometricAvailable: available, biometricChecked: true });
      if (!available) return false;
      const confirmed = await platformAdapters.biometrics.authenticate('Confirm it is you');
      if (!confirmed) return false;
    }
    setBiometricUnlockEnabled(enabled);
    set({ biometricEnabled: enabled });
    return true;
  },

  setLockEnabled: async (enabled, password) => {
    const record = loadAuthRecord();
    if (!record) return false;
    if (enabled) {
      persistLockEnabled(true);
      set({ lockEnabled: true });
      return true;
    }
    if (!password) return false;
    const key = await verifyPassphrase(record, password, platformAdapters.crypto);
    if (!key) {
      get().registerFailedUnlock();
      return false;
    }
    persistLockEnabled(false);
    set({ lockEnabled: false, failedUnlockAttempts: 0, passphraseRetryAfterMs: 0 });
    return true;
  },

  registerFailedUnlock: () =>
    set((state) => ({ failedUnlockAttempts: Math.min(99, state.failedUnlockAttempts + 1) })),

  refreshUnlockThrottle: () => {
    const remainingMs = getPassphraseUnlockThrottle().remainingMs;
    set({ passphraseRetryAfterMs: remainingMs });
    return remainingMs;
  },

  logout: () => {
    sessionKey = null;
    // The private vault key must not survive an app logout.
    useVaultStore.getState().lock();
    // With the app lock disabled the library stays open: this only clears the
    // in-memory vault key, which is exactly what "Lock now" promises.
    if (!get().lockEnabled) return;
    set({
      status: 'locked',
      hasCredentials: Boolean(loadAuthRecord()),
      biometricEnabled: isBiometricUnlockEnabled(),
      passphraseRetryAfterMs: getPassphraseUnlockThrottle().remainingMs,
    });
  },
}));

export function getSessionKey(): CryptoKey | null {
  return sessionKey;
}

/** Read-only snapshot for the lock screen countdown. */
export function getPassphraseThrottle() {
  return getPassphraseUnlockThrottle();
}
