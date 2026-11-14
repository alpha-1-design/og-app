import { create } from 'zustand';
import { platformAdapters } from '../services/auth/adapters';
import {
  createAuthRecord,
  isBiometricUnlockEnabled,
  loadAuthRecord,
  saveAuthRecord,
  setBiometricUnlockEnabled,
  verifyPassphrase,
} from '../services/auth/authService';

export type AuthStatus = 'loading' | 'locked' | 'unlocked';

interface AuthState {
  status: AuthStatus;
  hasCredentials: boolean;
  failedUnlockAttempts: number;
  biometricEnabled: boolean;
  biometricAvailable: boolean;
  biometricChecked: boolean;
  setCredentials: (password: string) => Promise<void>;
  unlockWithPassword: (password: string) => Promise<boolean>;
  unlockWithBiometrics: () => Promise<boolean>;
  refreshBiometricAvailability: () => Promise<boolean>;
  setBiometricEnabled: (enabled: boolean) => Promise<boolean>;
  registerFailedUnlock: () => void;
  logout: () => void;
}

let sessionKey: CryptoKey | null = null;

export const useAuthStore = create<AuthState>()((set, get) => ({
  status: 'locked',
  hasCredentials: Boolean(loadAuthRecord()),
  failedUnlockAttempts: 0,
  biometricEnabled: isBiometricUnlockEnabled(),
  biometricAvailable: false,
  biometricChecked: false,

  setCredentials: async (password) => {
    const { record, key } = await createAuthRecord(password, platformAdapters.crypto);
    saveAuthRecord(record);
    sessionKey = key;
    set({
      status: 'unlocked',
      hasCredentials: true,
      failedUnlockAttempts: 0,
      biometricEnabled: false,
    });
  },

  unlockWithPassword: async (password) => {
    const record = loadAuthRecord();
    if (!record) return false;
    const key = await verifyPassphrase(record, password, platformAdapters.crypto);
    if (!key) {
      get().registerFailedUnlock();
      return false;
    }
    sessionKey = key;
    set({ status: 'unlocked', hasCredentials: true, failedUnlockAttempts: 0 });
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
    // vault still asks for its own passphrase.
    sessionKey = null;
    set({ status: 'unlocked', hasCredentials: true, failedUnlockAttempts: 0, biometricAvailable: true, biometricChecked: true });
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

  registerFailedUnlock: () =>
    set((state) => ({ failedUnlockAttempts: Math.min(99, state.failedUnlockAttempts + 1) })),

  logout: () => {
    sessionKey = null;
    set({
      status: 'locked',
      hasCredentials: Boolean(loadAuthRecord()),
      biometricEnabled: isBiometricUnlockEnabled(),
    });
  },
}));

export function getSessionKey(): CryptoKey | null {
  return sessionKey;
}
