import { describe, expect, it, vi } from 'vitest';
import { APP_VERSION, LATEST_RELEASES_API } from '../../config/appInfo';
import {
  channelForInstaller,
  checkForUpdate,
  isNewerVersion,
  isUpdateAvailable,
  updateAdvice,
  updateDestination,
} from '../updater';

const releasePayload = {
  tag_name: 'v0.3.0',
  name: 'OG 0.3.0',
  body: 'New update flow.',
  published_at: '2026-02-01T00:00:00Z',
  html_url: 'https://github.com/alpha-1-design/og-app/releases/tag/v0.3.0',
  draft: false,
  prerelease: false,
  assets: [{ name: 'og-v0.3.0.apk', browser_download_url: 'https://example.invalid/og.apk' }],
};

const beta3Release = {
  tag_name: 'v0.2.0-beta.3',
  name: 'OG v0.2.0-beta.3 — public beta',
  body: 'Signed beta for OG.',
  published_at: '2026-12-18T10:45:27Z',
  html_url: 'https://github.com/alpha-1-design/og-app/releases/tag/v0.2.0-beta.3',
  draft: false,
  prerelease: true,
  assets: [{ name: 'og-v0.2.0-beta.3.apk', browser_download_url: 'https://example.invalid/og-beta3.apk' }],
};

const beta2Release = {
  ...beta3Release,
  tag_name: 'v0.2.0-beta.2',
  name: 'OG v0.2.0-beta.2 — private beta',
  published_at: '2026-12-16T14:06:38Z',
  html_url: 'https://github.com/alpha-1-design/og-app/releases/tag/v0.2.0-beta.2',
};

const beta10Release = {
  ...beta3Release,
  tag_name: 'v0.2.0-beta.10',
  name: 'OG v0.2.0-beta.10 — public beta',
  html_url: 'https://github.com/alpha-1-design/og-app/releases/tag/v0.2.0-beta.10',
};

function mockFetch(payload: unknown = [releasePayload]): typeof fetch {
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
    expect(isNewerVersion('1.0.0', '1.0.0-beta.1')).toBe(true);
    expect(isNewerVersion('0.2.0-beta.3', '0.2.0-beta.2')).toBe(true);
    expect(isNewerVersion('0.2.0-beta.2', '0.2.0-beta.3')).toBe(false);
    expect(isNewerVersion('0.2.0-beta.10', '0.2.0-beta.3')).toBe(true);
    expect(isNewerVersion('0.3.0-beta.1', '0.2.0')).toBe(true);
  });

  it('treats the beta versionCode as the installed beta number', () => {
    // beta.3 ships versionName 0.2.0 with versionCode 3.
    expect(isUpdateAvailable('0.2.0-beta.3', '0.2.0', 3)).toBe(false);
    // A tester on beta.2 (versionCode 2) is offered beta.3.
    expect(isUpdateAvailable('0.2.0-beta.3', '0.2.0', 2)).toBe(true);
    // Web builds have no versionCode, so the same beta is not offered as new.
    expect(isUpdateAvailable('0.2.0-beta.3', '0.2.0', 0)).toBe(false);
    // A tester on beta.3 (versionCode 3) is offered the beta.4 fix, and a
    // tester already on beta.4 (versionCode 4) sees that they are up to date.
    expect(isUpdateAvailable('0.2.0-beta.4', '0.2.0', 3)).toBe(true);
    expect(isUpdateAvailable('0.2.0-beta.4', '0.2.0', 4)).toBe(false);
    // A newer base version is always offered.
    expect(isUpdateAvailable('0.2.0-beta.3', '0.1.0', 1)).toBe(true);
  });

  it('classifies F-Droid and store installs conservatively', () => {
    expect(channelForInstaller('org.fdroid.fdroid', 'capacitor')).toBe('android');
    expect(channelForInstaller('org.fdroid.fdroid.privileged', 'capacitor')).toBe('android');
    expect(channelForInstaller('com.android.vending', 'capacitor')).toBe('android');
    expect(channelForInstaller('', 'capacitor')).toBe('github');
    expect(channelForInstaller('org.fdroid.fdroid', 'web')).toBe('web');
  });

  it('never offers a GitHub APK to a store install', async () => {
    const result = await checkForUpdate({
      fetch: mockFetch(),
      platformKind: 'capacitor',
      installInfo: async () => ({ installer: 'org.fdroid.fdroid', version: '0.2.0', versionCode: 2 }),
      now: () => 1234,
    });

    expect(result.channel).toBe('android');
    expect(result.updateAvailable).toBe(true);
    expect(result.latest?.version).toBe('0.3.0');
    expect(result.checkedAt).toBe(1234);
    expect(updateAdvice(result)).toContain('app store');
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

  it('reads the published betas from the release list instead of releases/latest', async () => {
    const fetcher = mockFetch([beta3Release, beta2Release]);
    const result = await checkForUpdate({
      fetch: fetcher,
      platformKind: 'capacitor',
      installInfo: async () => ({ installer: '', version: '0.2.0', versionCode: 3 }),
    });

    expect(fetcher).toHaveBeenCalledWith(LATEST_RELEASES_API, expect.anything());
    expect(String(vi.mocked(fetcher).mock.calls[0]?.[0])).not.toContain('/releases/latest');
    expect(result.latest?.version).toBe('0.2.0-beta.3');
    expect(result.latest?.title).toBe('OG v0.2.0-beta.3 — public beta');
    expect(result.latest?.apkUrl).toBe('https://example.invalid/og-beta3.apk');
    // The screenshot bug: the installed beta.3 build is up to date, not an error.
    expect(result.updateAvailable).toBe(false);
    expect(updateDestination(result)).toBe(beta3Release.html_url);
  });

  it('offers the newest beta to an older beta install', async () => {
    const result = await checkForUpdate({
      fetch: mockFetch([beta3Release, beta2Release]),
      platformKind: 'capacitor',
      installInfo: async () => ({ installer: '', version: '0.2.0', versionCode: 2 }),
    });

    expect(result.latest?.version).toBe('0.2.0-beta.3');
    expect(result.updateAvailable).toBe(true);
    expect(updateAdvice(result)).toContain('signed release page');
  });

  it('ignores drafts and picks the highest version, not the first row', async () => {
    const draft = { ...beta10Release, draft: true };
    const result = await checkForUpdate({
      fetch: mockFetch([beta2Release, draft, beta3Release, beta10Release]),
      platformKind: 'capacitor',
      installInfo: async () => ({ installer: '', version: '0.2.0', versionCode: 3 }),
    });

    expect(result.latest?.version).toBe('0.2.0-beta.10');
    expect(result.updateAvailable).toBe(true);
  });

  it('reports no update when the release list is empty', async () => {
    const result = await checkForUpdate({
      fetch: mockFetch([]),
      platformKind: 'web',
    });

    expect(result.latest).toBeNull();
    expect(result.updateAvailable).toBe(false);
    expect(result.destinationUrl).toBe('https://github.com/alpha-1-design/og-app/releases');
  });

  it('reports a failed release lookup as an error', async () => {
    const failedFetch = vi.fn().mockResolvedValue({ ok: false, status: 503 }) as unknown as typeof fetch;
    await expect(checkForUpdate({ fetch: failedFetch, platformKind: 'web' })).rejects.toThrow('503');
  });
});
