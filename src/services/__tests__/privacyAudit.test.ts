import { describe, expect, it } from 'vitest';
import type { ExposureWarnings } from '../../platform';
import { buildExposureWarnings, describePermission } from '../privacyAudit';

const clean: ExposureWarnings = {
  adbEnabled: false,
  debuggable: false,
  overlaysGranted: false,
  accessibilityServices: [],
};

describe('buildExposureWarnings', () => {
  it('stays quiet when nothing is exposed', () => {
    expect(buildExposureWarnings(clean)).toHaveLength(1);
    expect(buildExposureWarnings(clean)[0].level).toBe('info');
  });

  it('warns about ADB, debuggable builds and accessibility services', () => {
    const entries = buildExposureWarnings({
      ...clean,
      adbEnabled: true,
      debuggable: true,
      accessibilityServices: ['com.example/.Service'],
    });
    expect(entries.filter((entry) => entry.level === 'caution')).toHaveLength(3);
    expect(entries.some((entry) => entry.text.includes('accessibility'))).toBe(true);
  });

  it('surfaces overlay permission as info, not panic', () => {
    const entries = buildExposureWarnings({ ...clean, overlaysGranted: true });
    expect(entries[0].level).toBe('info');
  });
});

describe('describePermission', () => {
  it('maps known permissions to friendly labels', () => {
    expect(describePermission('android.permission.POST_NOTIFICATIONS').label).toBe('Notifications');
  });

  it('falls back to the short name for unknown permissions', () => {
    expect(describePermission('android.permission.SOMETHING_NEW').label).toBe('SOMETHING_NEW');
  });
});