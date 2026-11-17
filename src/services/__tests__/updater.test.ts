import { describe, expect, it, vi } from 'vitest';
import { APP_VERSION, FDROID_URL } from '../../config/appInfo';
import {
  channelForInstaller,
  checkForUpdate,
  isNewerVersion,
  updateDestination,
} from '../updater';

const releasePayload = {
  tag_name: 'v0.3.0',
  name: 'OG 0.3.0',
  body: 'New update flow.',
  published_at: '2026-02-01T00:00:00Z',
  html_url: 'https://github.com/alpha-1-design/og-app/releases/tag/v0.3.0',
  assets: [{ name: 'og-v0.3.0.apk', browser_download_url: 'https://example.invalid/og.apk' }],
};

function mockFetch(payload = releasePayload): typeof fetch {
  return vi.fn().mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => payload,
  }) as unknown as typeof fetch;
}

describe('updater', () => {
  it('compares release versions without being confused by prerelease tags', () => {
    expect(isNewerVersion('v0.3.0', APP_VERSION)).toBe(true);
    expect(isNewerVersion('0.2.0', APP_VERSION)).toBe(false);
    expect(isNewerVersion('0.1.9', APP_VERSION)).toBe(false);
    expect(isNewerVersion('1.0.0-beta.1', '1.0.0')).toBe(false);
  });

  it('classifies F-Droid and store installs conservatively', () => {
    expect(channelForInstaller('org.fdroid.fdroid', 'capacitor')).toBe('fdroid');
    expect(channelForInstaller('org.fdroid.fdroid.privileged', 'capacitor')).toBe('fdroid');
    expect(channelForInstaller('com.android.vending', 'capacitor')).toBe('android');
    expect(channelForInstaller('', 'capacitor')).toBe('github');
    expect(channelForInstaller('org.fdroid.fdroid', 'web')).toBe('web');
  });

  it('sends F-Droid installs to F-Droid instead of a GitHub APK', async () => {
    const result = await checkForUpdate({
      fetch: mockFetch(),
      platformKind: 'capacitor',
      installInfo: async () => ({ installer: 'org.fdroid.fdroid', version: '0.2.0', versionCode: 2 }),
      now: () => 1234,
    });

    expect(result.channel).toBe('fdroid');
    expect(result.updateAvailable).toBe(true);
    expect(result.latest?.version).toBe('0.3.0');
    expect(result.checkedAt).toBe(1234);
    expect(updateDestination(result)).toBe(FDROID_URL);
    expect(result.latest?.apkUrl).toBeTruthy();
  });

  it('keeps direct installs on the release page and never auto-installs', async () => {
    const result = await checkForUpdate({
      fetch: mockFetch(),
      platformKind: 'capacitor',
      installInfo: async () => ({ installer: '', version: '0.2.0', versionCode: 2 }),
    });

    expect(result.channel).toBe('github');
    expect(updateDestination(result)).toBe(releasePayload.html_url);
  });

  it('works on the web without touching native install metadata', async () => {
    const installInfo = vi.fn();
    const result = await checkForUpdate({
      fetch: mockFetch(),
      platformKind: 'web',
      installInfo,
    });

    expect(installInfo).not.toHaveBeenCalled();
    expect(result.channel).toBe('web');
    expect(result.updateAvailable).toBe(true);
  });

  it('reports a failed release lookup as an error', async () => {
    const failedFetch = vi.fn().mockResolvedValue({ ok: false, status: 503 }) as unknown as typeof fetch;
    await expect(checkForUpdate({ fetch: failedFetch, platformKind: 'web' })).rejects.toThrow('503');
  });
});
