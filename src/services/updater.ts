import {
  APP_VERSION,
  FDROID_URL,
  LATEST_RELEASE_API,
  RELEASES_URL,
} from '../config/appInfo';
import { getNativeInstallInfo } from '../platform/capacitor/appInfo';
import { getPlatform } from '../platform/runtime';

export type UpdateChannel = 'web' | 'fdroid' | 'github' | 'android';

export interface InstallInfo {
  installer: string;
  version: string;
  versionCode: number;
}

export interface UpdateRelease {
  version: string;
  title: string;
  notes: string;
  publishedAt: string | null;
  htmlUrl: string;
  apkUrl: string | null;
}

export interface UpdateCheckResult {
  currentVersion: string;
  latest: UpdateRelease | null;
  updateAvailable: boolean;
  channel: UpdateChannel;
  destinationUrl: string;
  checkedAt: number;
}

export interface UpdateContext {
  currentVersion: string;
  channel: UpdateChannel;
}

export interface UpdateEnvironment {
  fetch?: typeof fetch;
  installInfo?: () => Promise<InstallInfo>;
  platformKind?: string;
  now?: () => number;
}

interface GitHubAsset {
  name?: string;
  browser_download_url?: string;
}

interface GitHubRelease {
  tag_name?: string;
  name?: string;
  body?: string | null;
  published_at?: string;
  html_url?: string;
  assets?: GitHubAsset[];
}

const FALLBACK_INSTALL: InstallInfo = { installer: '', version: '', versionCode: 0 };

/** F-Droid signs builds itself, so a GitHub APK must never be offered as an in-place update. */
export function channelForInstaller(installer: string, platformKind = 'web'): UpdateChannel {
  if (platformKind !== 'capacitor') return 'web';
  const source = installer.toLowerCase();
  if (source.includes('fdroid')) return 'fdroid';
  if (source.includes('vending') || source.includes('amazon')) return 'android';
  return 'github';
}

export function isNewerVersion(latest: string, current: string): boolean {
  const next = parseVersion(latest);
  const installed = parseVersion(current);
  for (let index = 0; index < 3; index += 1) {
    if (next[index] !== installed[index]) return next[index] > installed[index];
  }
  return isPrerelease(current) && !isPrerelease(latest);
}

export function updateDestination(result: UpdateCheckResult): string {
  if (result.channel === 'fdroid') return FDROID_URL;
  return result.latest?.htmlUrl || RELEASES_URL;
}

export function updateAdvice(result: UpdateCheckResult): string {
  if (result.channel === 'fdroid') {
    return 'F-Droid signs its own builds. Open the F-Droid listing to update; do not side-load a GitHub APK over this install.';
  }
  if (result.channel === 'web') {
    return 'The web build is served fresh. The check only read the public release feed; no library data was sent and no APK is needed.';
  }
  if (result.channel === 'android') {
    return 'This install came from an app store. Use that store for updates so the signing key keeps matching.';
  }
  return 'Open the signed release page and install a build that matches your current signing channel.';
}

export async function getUpdateContext(environment: UpdateEnvironment = {}): Promise<UpdateContext> {
  const platformKind = environment.platformKind ?? getPlatform().kind;
  let install = FALLBACK_INSTALL;
  if (platformKind === 'capacitor' && environment.installInfo) {
    install = await environment.installInfo().catch(() => FALLBACK_INSTALL);
  }
  return {
    currentVersion: install.version || APP_VERSION,
    channel: channelForInstaller(install.installer, platformKind),
  };
}

export async function checkForUpdate(environment: UpdateEnvironment = {}): Promise<UpdateCheckResult> {
  const fetcher = environment.fetch ?? fetch;
  const platformKind = environment.platformKind ?? getPlatform().kind;
  let install = FALLBACK_INSTALL;
  if (platformKind === 'capacitor') {
    const readInstall = environment.installInfo ?? getNativeInstallInfo;
    install = await readInstall().catch(() => FALLBACK_INSTALL);
  }

  const response = await fetcher(LATEST_RELEASE_API, {
    headers: { Accept: 'application/vnd.github+json' },
    cache: 'no-store',
  });
  if (!response.ok) {
    throw new Error(`Release check failed (${response.status}).`);
  }

  const payload = (await response.json()) as GitHubRelease;
  const latest = normalizeRelease(payload);
  const currentVersion = install.version || APP_VERSION;
  const channel = channelForInstaller(install.installer, platformKind);
  const result: UpdateCheckResult = {
    currentVersion,
    latest,
    updateAvailable: latest !== null && isNewerVersion(latest.version, currentVersion),
    channel,
    destinationUrl: RELEASES_URL,
    checkedAt: environment.now?.() ?? Date.now(),
  };
  return { ...result, destinationUrl: updateDestination(result) };
}

function parseVersion(value: string): number[] {
  const cleaned = value.trim().replace(/^v/i, '').split(/[+-]/, 1)[0] ?? '';
  const parts = cleaned.split('.').map((part) => Number.parseInt(part, 10));
  return [0, 1, 2].map((index) => (Number.isFinite(parts[index]) ? (parts[index] ?? 0) : 0));
}

function isPrerelease(value: string): boolean {
  return /[-+.]?(alpha|beta|rc|pre|dev)/i.test(value);
}

function normalizeRelease(payload: GitHubRelease): UpdateRelease | null {
  const tag = payload.tag_name?.trim() || payload.name?.trim() || '';
  if (!tag) return null;
  const apk = payload.assets?.find((asset) => asset.name?.toLowerCase().endsWith('.apk'));
  return {
    version: tag.replace(/^v/i, ''),
    title: payload.name?.trim() || tag,
    notes: payload.body?.trim() || 'No release notes were provided.',
    publishedAt: payload.published_at ?? null,
    htmlUrl: payload.html_url || RELEASES_URL,
    apkUrl: apk?.browser_download_url ?? null,
  };
}
