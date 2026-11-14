import type { CryptoApi } from '../index';
import { WebCryptoApi } from '../web/crypto';

/**
 * Android WebView exposes the same WebCrypto implementation the web build uses,
 * so the on-device adapter delegates instead of keeping a second crypto path.
 * This is what makes password setup and unlock work inside the native app.
 */
export class CapacitorCrypto implements CryptoApi {
  private readonly web = new WebCryptoApi();

  deriveKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
    return this.web.deriveKey(password, salt);
  }

  encrypt(key: CryptoKey, data: Uint8Array): Promise<Uint8Array> {
    return this.web.encrypt(key, data);
  }

  decrypt(key: CryptoKey, data: Uint8Array): Promise<Uint8Array> {
    return this.web.decrypt(key, data);
  }

  randomBytes(length: number): Uint8Array {
    return this.web.randomBytes(length);
  }
}
