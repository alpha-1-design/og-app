import { getPlatform } from '../platform/runtime';
import { useLibraryStore } from '../store/useLibraryStore';
import { useVaultStore } from '../store/useVaultStore';
import { clearCrashes, readCrashes } from './crashCapture';

/** The developer address every issue report is addressed to. */
const RECIPIENT = 'alphariansamuel@gmail.com';

export interface IssueReport {
  recipient: string;
  subject: string;
  body: string;
  fileName: string;
  content: string;
}

export function reportRecipient(): string {
  return RECIPIENT;
}

/** Filesystem-safe local timestamp for the report file name, e.g. 2026-11-20_14-07-33. */
function stamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}`;
}

/**
 * Everything a tester can safely share: app/device facts, library counts and
 * the last few captured crashes. Titles, paths and file contents never leave
 * the phone — the report exists so crashes arrive with context, not content.
 */
export async function buildIssueReport(note: string): Promise<IssueReport> {
  const platform = getPlatform().kind;
  const device = (await getPlatform().diagnostics.getDeviceInfo?.().catch(() => null)) ?? null;
  const items = useLibraryStore.getState().items;
  const counts = new Map<string, number>();
  for (const item of items) counts.set(item.kind, (counts.get(item.kind) ?? 0) + 1);
  const countLine =
    [...counts.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([kind, n]) => `${kind}: ${n}`)
      .join(', ') || 'none';
  const vaultEnabled = useVaultStore.getState().enabled;
  const crashes = readCrashes();
  const nativeCrashes =
    (await getPlatform().diagnostics.readNativeCrashes?.().catch(() => ({ reports: [] })))?.reports ?? [];

  const lines: string[] = [
    'OG issue report',
    '===============',
    `Generated: ${new Date().toISOString()}`,
    note.trim() ? `Tester note: ${note.trim()}` : 'Tester note: (none)',
    '',
    '-- App --',
    `Version: ${device?.appVersion || 'unknown'}`,
    `Version code: ${device?.versionCode ?? 'unknown'}`,
    `Installed from: ${device?.installer || 'unknown'}`,
    `Runtime: ${platform}`,
    '',
    '-- Device --',
    `Manufacturer: ${device?.manufacturer || 'unknown'}`,
    `Model: ${device?.model || 'unknown'}`,
    `Android: ${device?.osRelease || 'unknown'}${device?.sdkInt ? ` (API ${device.sdkInt})` : ''}`,
    '',
    '-- Library (counts only, never contents) --',
    `Items: ${items.length} (${countLine})`,
    `Private vault: ${vaultEnabled ? 'enabled' : 'not set up'}`,
    '',
    '-- Recent captured errors --',
  ];
  if (crashes.length === 0) {
    lines.push('(none captured)');
  } else {
    for (const crash of crashes) {
      lines.push(`[${new Date(crash.at).toISOString()}] ${crash.kind}: ${crash.message}`);
      if (crash.stack) lines.push(crash.stack.split('\n').slice(0, 8).join('\n'));
      lines.push('');
    }
  }

  lines.push('', '-- Native (Android) crash files --');
  if (nativeCrashes.length === 0) {
    lines.push('(none captured)');
  } else {
    for (const report of nativeCrashes) {
      lines.push(report.trimEnd());
      lines.push('');
    }
  }

  const content = lines.join('\n').trimEnd() + '\n';
  const version = device?.appVersion || 'unknown';
  return {
    recipient: RECIPIENT,
    subject: `OG issue report (v${version}, ${platform})`,
    body: `Hi,\n\n${note.trim() || 'A tester reported an issue.'}\n\nThe full report is attached.\n`,
    fileName: `og-report-${stamp()}.txt`,
    content,
  };
}

/** Builds the report, hands it to the email app, and clears the crash logs on
 * success so the next report only holds fresh errors. False means nothing opened. */
export async function sendIssueReport(note: string): Promise<{ started: boolean }> {
  const report = await buildIssueReport(note);
  const result = await getPlatform().diagnostics.composeReportEmail?.(report);
  const started = Boolean(result?.started);
  if (started) {
    clearCrashes();
    await getPlatform().diagnostics.clearNativeCrashes?.().catch(() => undefined);
  }
  return { started };
}
