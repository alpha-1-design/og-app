import { create } from 'zustand';
import { platformAdapters } from '../services/auth/adapters';
import { createAuthRecord, loadAuthRecord, saveAuthRecord, verifyPassphrase } from '../services/auth/authService';

export type AuthStatus = 'loading' | 'locked' | 'unlocked';

interface AuthState {
  status: AuthStatus;
  hasCredentials: boolean;
  failedUnlockAttempts: number;
  setCredentials: (password: string) => Promise<void>;
  unlockWithPassword: (password: string) => Promise<boolean>;
  unlockWithBiometrics: () => Promise<boolean>;
  registerFailedUnlock: () => void;
  logout: () => void;
}

let sessionKey: CryptoKey | null = null;

export const useAuthStore = create<AuthState>()((set, get) => ({
  status: 'locked',
  hasCredentials: Boolean(loadAuthRecord()),
  failedUnlockAttempts: 0,
  setCredentials: async (password) => {
    const { record, key } = await createAuthRecord(password, platformAdapters.crypto);
    saveAuthRecord(record);
    sessionKey = key;
    set({ status: 'unlocked', hasCredentials: true, failedUnlockAttempts: 0 });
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
    if (!sessionKey) return false;
    if (!(await platformAdapters.biometrics.isAvailable())) return false;
    if (!(await platformAdapters.biometrics.authenticate('Unlock oG'))) {
      get().registerFailedUnlock();
      return false;
    }
    set({ status: 'unlocked', hasCredentials: true, failedUnlockAttempts: 0 });
    return true;
  },
  registerFailedUnlock: () =>
    set((state) => ({ failedUnlockAttempts: Math.min(99, state.failedUnlockAttempts + 1) })),
  logout: () => {
    sessionKey = null;
    set({ status: 'locked', hasCredentials: Boolean(loadAuthRecord()) });
  },
}));

export function getSessionKey(): CryptoKey | null {
  return sessionKey;
}
