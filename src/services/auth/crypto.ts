import type { CryptoApi } from '../../platform';

const encoder = new TextEncoder();
const IV_BYTES = 12;
const PBKDF2_ITERATIONS = 210_000;

/** Fresh copies are ArrayBuffer-backed, which is what WebCrypto params require under TS 5.9 typed-array generics. */
const buffer = (bytes: Uint8Array): Uint8Array<ArrayBuffer> => new Uint8Array(bytes);

export const webCrypto: CryptoApi = {
  async deriveKey(password, salt) {
    const baseKey = await crypto.subtle.importKey('raw', buffer(encoder.encode(password)), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: buffer(salt), iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt'],
    );
  },

  async encrypt(key, data) {
    const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
    const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: buffer(iv) }, key, buffer(data));
    const out = new Uint8Array(IV_BYTES + ciphertext.byteLength);
    out.set(iv);
    out.set(new Uint8Array(ciphertext), IV_BYTES);
    return out;
  },

  async decrypt(key, data) {
    return new Uint8Array(
      await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buffer(data.slice(0, IV_BYTES)) }, key, buffer(data.slice(IV_BYTES))),
    );
  },

  randomBytes(length) {
    return crypto.getRandomValues(new Uint8Array(length));
  },
};
