import type { BiometricsApi } from '../index';

export class WebBiometrics implements BiometricsApi {
  async isAvailable(): Promise<boolean> {
    if (!window.PublicKeyCredential) return false;
    try {
      return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    } catch {
      return false;
    }
  }

  async authenticate(reason: string): Promise<boolean> {
    void reason;
    if (!navigator.credentials) return false;
    try {
      const credential = await navigator.credentials.get({
        publicKey: {
          challenge: crypto.getRandomValues(new Uint8Array(32)),
          timeout: 60_000,
          userVerification: 'required',
          allowCredentials: [],
        },
      });
      return credential !== null;
    } catch {
      return false;
    }
  }
}
