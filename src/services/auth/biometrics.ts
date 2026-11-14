import type { BiometricsApi } from '../../platform';

export const webBiometrics: BiometricsApi = {
  isAvailable: async () => false,
  authenticate: async () => false,
};
