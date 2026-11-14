import type { CryptoApi } from '../index';

export class CapacitorCrypto implements CryptoApi {
  async deriveKey(): Promise<CryptoKey> {
    throw new Error('CapacitorCrypto.deriveKey not implemented');
  }

  async encrypt(): Promise<Uint8Array> {
    throw new Error('CapacitorCrypto.encrypt not implemented');
  }

  async decrypt(): Promise<Uint8Array> {
    throw new Error('CapacitorCrypto.decrypt not implemented');
  }

  randomBytes(): Uint8Array {
    throw new Error('CapacitorCrypto.randomBytes not implemented');
  }
}
