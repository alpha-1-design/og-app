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

export const useVaultStore = create<VaultState>()((set) => ({
  enabled: Boolean(loadVaultRecord()),
  unlocked: false,
  setup: async (passphrase) => {
    const { record, key } = await createVaultRecord(passphrase, platformAdapters.crypto);
    saveVaultRecord(record);
    vaultKey = key;
    set({ enabled: true, unlocked: true });
  },
  unlock: async (passphrase) => {
    const record = loadVaultRecord();
    if (!record) return false;
    const key = await verifyVaultPassphrase(record, passphrase, platformAdapters.crypto);
    if (!key) return false;
    vaultKey = key;
    set({ unlocked: true });
    return true;
  },
  lock: () => {
    vaultKey = null;
    set({ unlocked: false });
  },
}));

export function getVaultKey(): CryptoKey | null {
  return vaultKey;
}
