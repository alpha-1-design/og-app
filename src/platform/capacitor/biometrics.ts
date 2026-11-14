import type { BiometricsApi } from '../index';

export class CapacitorBiometrics implements BiometricsApi {
  async isAvailable(): Promise<boolean> {
    throw new Error('CapacitorBiometrics.isAvailable not implemented');
  }

  async authenticate(): Promise<boolean> {
    throw new Error('CapacitorBiometrics.authenticate not implemented');
  }
}
