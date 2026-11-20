import type { CryptoApi } from '../../platform';
import { bytesToHex, hexToBytes } from './bytes';
import { assertPassphrase, SALT_BYTES } from './policy';
import { readJson, writeJson } from './storage';

const STORAGE_KEY = 'og.auth.record';
const VERIFIER_TEXT = 'og.auth.verifier.v1';
const encoder = new TextEncoder();
const decoder = new TextDecoder();

export interface AuthRecord {
  salt: string;
  verifier: string;
  biometricEnabled: boolean;
  /** False only when the user turned the app lock off; legacy records omit it and stay locked. */
  lockEnabled?: boolean;
}

export function loadAuthRecord(): AuthRecord | null {
  return readJson<AuthRecord>(STORAGE_KEY);
}

export function saveAuthRecord(record: AuthRecord): void {
  writeJson(STORAGE_KEY, record);
}

export function isBiometricUnlockEnabled(): boolean {
  return Boolean(loadAuthRecord()?.biometricEnabled);
}

export function setBiometricUnlockEnabled(enabled: boolean): void {
  const record = loadAuthRecord();
  if (!record) return;
  saveAuthRecord({ ...record, biometricEnabled: enabled });
}

/** Records without the flag (or missing credentials) always count as locked. */
export function isLockEnabled(): boolean {
  return loadAuthRecord()?.lockEnabled !== false;
}

export function setLockEnabled(enabled: boolean): void {
  const record = loadAuthRecord();
  if (!record) return;
  saveAuthRecord({ ...record, lockEnabled: enabled });
}

export async function createAuthRecord(
  passphrase: string,
  crypto: CryptoApi,
): Promise<{ record: AuthRecord; key: CryptoKey }> {
  assertPassphrase(passphrase);
  const salt = crypto.randomBytes(SALT_BYTES);
  const key = await crypto.deriveKey(passphrase, salt);
  const verifier = await crypto.encrypt(key, encoder.encode(VERIFIER_TEXT));
  return { record: { salt: bytesToHex(salt), verifier: bytesToHex(verifier), biometricEnabled: false, lockEnabled: true }, key };
}

export async function verifyPassphrase(
  record: AuthRecord,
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
