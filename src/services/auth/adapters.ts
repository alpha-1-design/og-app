import type { BiometricsApi, CryptoApi } from '../../platform';
import { webBiometrics } from './biometrics';
import { webCrypto } from './crypto';

export const platformAdapters: { crypto: CryptoApi; biometrics: BiometricsApi } = {
  crypto: webCrypto,
  biometrics: webBiometrics,
};
