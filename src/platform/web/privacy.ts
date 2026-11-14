import type { PrivacyApi } from '../index';

export class WebPrivacy implements PrivacyApi {
  async setSecure(): Promise<void> {
    // Screenshot blocking is an Android window flag; browsers have no equivalent.
  }

  async isSecure(): Promise<boolean> {
    return false;
  }
}
