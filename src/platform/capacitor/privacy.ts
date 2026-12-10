import { registerPlugin } from '@capacitor/core';
import type { ExposureWarnings, PrivacyApi } from '../index';

interface NativePrivacyPlugin {
  setSecure(options: { enabled: boolean }): Promise<void>;
  isSecure(): Promise<{ enabled: boolean }>;
  exposureWarnings(): Promise<ExposureWarnings>;
  listPermissions(): Promise<{ permissions: string[] }>;
  openPermissionSettings(options: { target: 'app' | 'allFiles' }): Promise<void>;
}

const native = registerPlugin<NativePrivacyPlugin>('Privacy');

export class CapacitorPrivacy implements PrivacyApi {
  async setSecure(enabled: boolean): Promise<void> {
    await native.setSecure({ enabled });
  }

  async isSecure(): Promise<boolean> {
    const result = await native.isSecure();
    return result.enabled;
  }

  async getExposureWarnings(): Promise<ExposureWarnings> {
    return native.exposureWarnings();
  }

  async listDeclaredPermissions(): Promise<string[]> {
    const result = await native.listPermissions();
    return result.permissions;
  }

  async openPermissionSettings(target: 'app' | 'allFiles'): Promise<void> {
    await native.openPermissionSettings({ target });
  }
}
