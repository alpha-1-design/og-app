import type { PrivacyApi } from '../index';

export class TauriPrivacy implements PrivacyApi {
  async setSecure(): Promise<void> {
    throw new Error('Tauri privacy controls are not implemented yet.');
  }

  async isSecure(): Promise<boolean> {
    throw new Error('Tauri privacy controls are not implemented yet.');
  }
}
