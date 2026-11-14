import type { CryptoApi } from '../../platform';
import { bytesToHex, hexToBytes } from '../auth/bytes';
import { assertPassphrase, SALT_BYTES } from '../auth/policy';
import { readJson, writeJson } from '../auth/storage';

const STORAGE_KEY = 'og.vault.record';
const VERIFIER_TEXT = 'og.vault.verifier.v1';
const encoder = new TextEncoder();
const decoder = new TextDecoder();

export interface VaultRecord {
  salt: string;
  verifier: string;
}

export function loadVaultRecord(): VaultRecord | null {
  return readJson<VaultRecord>(STORAGE_KEY);
}

export function saveVaultRecord(record: VaultRecord): void {
  writeJson(STORAGE_KEY, record);
}

export async function createVaultRecord(
  passphrase: string,
  crypto: CryptoApi,
): Promise<{ record: VaultRecord; key: CryptoKey }> {
  assertPassphrase(passphrase);
  const salt = crypto.randomBytes(SALT_BYTES);
  const key = await crypto.deriveKey(passphrase, salt);
  const verifier = await crypto.encrypt(key, encoder.encode(VERIFIER_TEXT));
  return { record: { salt: bytesToHex(salt), verifier: bytesToHex(verifier) }, key };
}

export async function verifyVaultPassphrase(
  record: VaultRecord,
  passphrase: string,
  crypto: CryptoApi,
): Promise<CryptoKey | null> {
  const key = await crypto.deriveKey(passphrase, hexToBytes(record.salt));
  try {
    return decoder.decode(await crypto.decrypt(key, hexToBytes(record.verifier))) === VERIFIER_TEXT ? key : null;
  } catch {
    return null;
  }
}
