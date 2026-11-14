import { registerPlugin } from '@capacitor/core';
import type { BiometricsApi } from '../index';

interface BiometricPlugin {
  isAvailable(): Promise<{ available: boolean; reason?: string }>;
  authenticate(options: { reason: string }): Promise<{ success: boolean; message?: string; errorCode?: number }>;
}

const nativeBiometric = registerPlugin<BiometricPlugin>('Biometric');

/** Native fingerprint / face unlock. Never throws: a missing sensor is simply "unavailable". */
export class CapacitorBiometrics implements BiometricsApi {
  async isAvailable(): Promise<boolean> {
    try {
      const result = await nativeBiometric.isAvailable();
      return Boolean(result?.available);
    } catch {
      return false;
    }
  }

  async authenticate(reason: string): Promise<boolean> {
    try {
      const result = await nativeBiometric.authenticate({ reason });
      return Boolean(result?.success);
    } catch {
      return false;
    }
  }
}
