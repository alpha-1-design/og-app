import type { BiometricsApi, CryptoApi } from '../../platform';
import { getPlatform } from '../../platform/runtime';

/**
 * Resolved lazily against the running platform. Previously this was pinned to the
 * web adapters, which is why biometrics never fired inside the Android shell.
 */
export const platformAdapters: { crypto: CryptoApi; biometrics: BiometricsApi } = {
  get crypto() {
    return getPlatform().crypto;
  },
  get biometrics() {
    return getPlatform().biometrics;
  },
};
