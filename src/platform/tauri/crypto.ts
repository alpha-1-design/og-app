import type { CryptoApi } from '../index';

export class TauriCrypto implements CryptoApi {
  async deriveKey(): Promise<CryptoKey> {
    throw new Error('TauriCrypto.deriveKey not implemented');
  }

  async encrypt(): Promise<Uint8Array> {
    throw new Error('TauriCrypto.encrypt not implemented');
  }

  async decrypt(): Promise<Uint8Array> {
    throw new Error('TauriCrypto.decrypt not implemented');
  }

  randomBytes(): Uint8Array {
    throw new Error('TauriCrypto.randomBytes not implemented');
  }
}
