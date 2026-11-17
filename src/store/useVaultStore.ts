import { create } from 'zustand';
import { platformAdapters } from '../services/auth/adapters';
import { createVaultRecord, loadVaultRecord, saveVaultRecord, verifyVaultPassphrase } from '../services/vault/vaultService';

interface VaultState {
  enabled: boolean;
  unlocked: boolean;
  setup: (passphrase: string) => Promise<void>;
  unlock: (passphrase: string) => Promise<boolean>;
  lock: () => void;
}

let vaultKey: CryptoKey | null = null;

type VaultLockListener = (unlocked: boolean) => void;
const lockListeners = new Set<VaultLockListener>();

/**
 * Lets the persistence layer refresh in-memory item contents when the vault key
 * appears/disappears. Returns an unsubscribe function.
 */
export function onVaultLockChange(listener: VaultLockListener): () => void {
  lockListeners.add(listener);
  return () => lockListeners.delete(listener);
}

function notifyLockChange(unlocked: boolean): void {
  for (const listener of lockListeners) {
    try {
      listener(unlocked);
    } catch {
      /* a failed refresh must not prevent locking/unlocking */
    }
  }
}

export const useVaultStore = create<VaultState>()((set) => ({
  enabled: Boolean(loadVaultRecord()),
  unlocked: false,
  setup: async (passphrase) => {
    const { record, key } = await createVaultRecord(passphrase, platformAdapters.crypto);
    saveVaultRecord(record);
    vaultKey = key;
    set({ enabled: true, unlocked: true });
    notifyLockChange(true);
  },
  unlock: async (passphrase) => {
    const record = loadVaultRecord();
    if (!record) return false;
    const key = await verifyVaultPassphrase(record, passphrase, platformAdapters.crypto);
    if (!key) return false;
    vaultKey = key;
    set({ unlocked: true });
    notifyLockChange(true);
    return true;
  },
  lock: () => {
    vaultKey = null; // never keep key material in memory while locked
    set({ unlocked: false });
    notifyLockChange(false);
  },
}));

export function getVaultKey(): CryptoKey | null {
  return vaultKey;
}
