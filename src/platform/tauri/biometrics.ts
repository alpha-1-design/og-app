import type { BiometricsApi } from '../index';

export class TauriBiometrics implements BiometricsApi {
  async isAvailable(): Promise<boolean> {
    throw new Error('TauriBiometrics.isAvailable not implemented');
  }

  async authenticate(): Promise<boolean> {
    throw new Error('TauriBiometrics.authenticate not implemented');
  }
}
