import { APP_VERSION, LATEST_RELEASES_API, RELEASES_URL } from '../config/appInfo';
import { getNativeInstallInfo } from '../platform/capacitor/appInfo';
import { getPlatform } from '../platform/runtime';

export type UpdateChannel = 'web' | 'github' | 'android';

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
  draft?: boolean;
  prerelease?: boolean;
  assets?: GitHubAsset[];
}

const FALLBACK_INSTALL: InstallInfo = { installer: '', version: '', versionCode: 0 };

/**
 * OG is published through GitHub releases for now. F-Droid and other stores
 * sign their own builds, so those installs are treated as store builds and
 * never pointed at a GitHub APK.
 */
export function channelForInstaller(installer: string, platformKind = 'web'): UpdateChannel {
  if (platformKind !== 'capacitor') return 'web';
  const source = installer.toLowerCase();
  if (source.includes('fdroid') || source.includes('vending') || source.includes('amazon')) return 'android';
  return 'github';
}

export function isNewerVersion(latest: string, current: string): boolean {
  const next = parseVersion(latest);
  const installed = parseVersion(current);
  for (let index = 0; index < 3; index += 1) {
    if (next[index] !== installed[index]) return next[index] > installed[index];
  }
  const nextPre = prereleaseParts(latest);
  const installedPre = prereleaseParts(current);
  if (!nextPre.length) return installedPre.length > 0;
  if (!installedPre.length) return false;
  const length = Math.max(nextPre.length, installedPre.length);
  for (let index = 0; index < length; index += 1) {
    const a = nextPre[index];
    const b = installedPre[index];
    if (a === b) continue;
    if (a === undefined) return false;
    if (b === undefined) return true;
    const aNumeric = /^\d+$/.test(a);
    const bNumeric = /^\d+$/.test(b);
    if (aNumeric && bNumeric) return Number(a) > Number(b);
    if (aNumeric !== bNumeric) return bNumeric;
    return a > b;
  }
  return false;
}

/**
 * OG betas keep the release version (`0.2.0`) in versionName and use the beta
 * number as the Android versionCode (beta.3 ships versionCode 3). Compare that
 * number with the installed versionCode so a tester on beta.2 is offered
 * beta.3, while a tester already on beta.3 sees that they are up to date.
 */
export function isUpdateAvailable(latest: string, current: string, versionCode = 0): boolean {
  if (isNewerVersion(latest, current)) return true;
  const latestBase = parseVersion(latest).join('.');
  const currentBase = parseVersion(current).join('.');
  if (latestBase !== currentBase) return false;
  if (!prereleaseParts(latest).length || prereleaseParts(current).length) return false;
  const betaNumber = trailingNumber(latest);
  return versionCode > 0 && betaNumber !== null && betaNumber > versionCode;
}

export function updateDestination(result: UpdateCheckResult): string {
  return result.latest?.htmlUrl || RELEASES_URL;
}

export function updateAdvice(result: UpdateCheckResult): string {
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

  const response = await fetcher(LATEST_RELEASES_API, {
    headers: { Accept: 'application/vnd.github+json' },
    cache: 'no-store',
  });
  if (!response.ok) {
    throw new Error(`Release check failed (${response.status}).`);
  }

  const payload: unknown = await response.json();
  const latest = selectLatestRelease(payload);
  const currentVersion = install.version || APP_VERSION;
  const channel = channelForInstaller(install.installer, platformKind);
  const result: UpdateCheckResult = {
    currentVersion,
    latest,
    updateAvailable:
      latest !== null && isUpdateAvailable(latest.version, currentVersion, install.versionCode),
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

function prereleaseParts(value: string): string[] {
  const withoutPrefix = value.trim().replace(/^v/i, '');
  const withoutBuild = withoutPrefix.split('+', 1)[0] ?? '';
  const dash = withoutBuild.indexOf('-');
  if (dash === -1) return [];
  return withoutBuild
    .slice(dash + 1)
    .toLowerCase()
    .split('.')
    .filter((part) => part.length > 0);
}

function trailingNumber(value: string): number | null {
  const parts = prereleaseParts(value);
  for (let index = parts.length - 1; index >= 0; index -= 1) {
    const part = parts[index] ?? '';
    if (/^\d+$/.test(part)) return Number(part);
  }
  return null;
}

function selectLatestRelease(payload: unknown): UpdateRelease | null {
  if (!Array.isArray(payload)) return null;
  let best: UpdateRelease | null = null;
  for (const entry of payload as GitHubRelease[]) {
    if (!entry || entry.draft) continue;
    const release = normalizeRelease(entry);
    if (!release) continue;
    if (!best || isNewerVersion(release.version, best.version)) best = release;
  }
  return best;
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
