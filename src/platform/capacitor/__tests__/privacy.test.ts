import { beforeEach, describe, expect, it, vi } from 'vitest';

const native = vi.hoisted(() => ({
  openPermissionSettings: vi.fn(async () => undefined),
}));

vi.mock('@capacitor/core', () => ({
  registerPlugin: () => native,
}));

import { CapacitorPrivacy } from '../privacy';

beforeEach(() => {
  native.openPermissionSettings.mockClear();
});

describe('CapacitorPrivacy permission settings', () => {
  it('opens the Android app permission screen', async () => {
    await new CapacitorPrivacy().openPermissionSettings('app');

    expect(native.openPermissionSettings).toHaveBeenCalledWith({ target: 'app' });
  });

  it('opens the Android all-files access screen', async () => {
    await new CapacitorPrivacy().openPermissionSettings('allFiles');

    expect(native.openPermissionSettings).toHaveBeenCalledWith({ target: 'allFiles' });
  });
});
