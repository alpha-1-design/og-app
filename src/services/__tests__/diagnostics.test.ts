import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReportEmailOptions } from '../../platform';
import type { OgItem } from '../../types/OgItem';
import { useLibraryStore } from '../../store/useLibraryStore';
import { useVaultStore } from '../../store/useVaultStore';
import { recordCrash, readCrashes } from '../crashCapture';
import { buildIssueReport, reportRecipient, sendIssueReport } from '../diagnostics';

const DEVICE = {
  manufacturer: 'Google',
  model: 'Pixel 8',
  brand: 'google',
  osRelease: '15',
  sdkInt: 35,
  appVersion: '1.2.3',
  versionCode: 10203,
  installer: 'com.android.vending',
};

const composeReportEmail = vi.fn(async (options: ReportEmailOptions) => ({
  started: options.recipient.length > 0,
}));
const readNativeCrashes = vi.fn(async () => ({
  reports: ['OG native (Java) crash\n======================\nThread: main\nNullPointerException at PlaybackService'],
}));
const clearNativeCrashes = vi.fn(async () => undefined);

vi.mock('../../platform/runtime', () => ({
  getPlatform: () => ({
    kind: 'capacitor',
    diagnostics: {
      getDeviceInfo: async () => DEVICE,
      composeReportEmail,
      readNativeCrashes,
      clearNativeCrashes,
    },
  }),
}));

const item = (overrides: Partial<OgItem>): OgItem => ({
  id: 'item-1',
  kind: 'image',
  title: 'secret-vacation-photo.jpg',
  mime: 'image/jpeg',
  size: 10,
  blobKey: null,
  sourceDevice: 'local',
  createdAt: 1,
  modifiedAt: 2,
  tags: [],
  collections: [],
  flags: { pinned: false, hidden: false, vault: false },
  metadata: {},
  ...overrides,
});

beforeEach(() => {
  localStorage.clear();
  composeReportEmail.mockClear();
  readNativeCrashes.mockClear();
  clearNativeCrashes.mockClear();
  useLibraryStore.setState({ items: [] });
  useVaultStore.setState({ enabled: false });
});

describe('buildIssueReport', () => {
  it('includes device facts, library counts and captured crashes', async () => {
    useLibraryStore.setState({ items: [item({}), item({ id: 'i2', kind: 'note', title: 'private-note.md' })] });
    useVaultStore.setState({ enabled: true });
    recordCrash({ kind: 'window', message: 'TypeError: boom', stack: 'at render' });

    const report = await buildIssueReport('The player froze');

    expect(report.recipient).toBe('alphariansamuel@gmail.com');
    expect(report.subject).toBe('OG issue report (v1.2.3, capacitor)');
    expect(report.fileName).toMatch(/^og-report-\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}\.txt$/);
    expect(report.content).toContain('Model: Pixel 8');
    expect(report.content).toContain('Android: 15 (API 35)');
    expect(report.content).toContain('Version: 1.2.3');
    expect(report.content).toContain('Tester note: The player froze');
    expect(report.content).toContain('Items: 2 (image: 1, note: 1)');
    expect(report.content).toContain('Private vault: enabled');
    expect(report.content).toContain('TypeError: boom');
    expect(report.content).toContain('-- Native (Android) crash files --');
    expect(report.content).toContain('NullPointerException at PlaybackService');
  });

  it('never includes item titles or paths', async () => {
    useLibraryStore.setState({ items: [item({ title: 'secret-vacation-photo.jpg' })] });

    const report = await buildIssueReport('');

    expect(report.content).not.toContain('secret-vacation-photo.jpg');
    expect(report.content).not.toContain('image/jpeg');
    expect(report.content).toContain('Tester note: (none)');
  });

  it('reports empty crash logs and no note cleanly', async () => {
    readNativeCrashes.mockResolvedValueOnce({ reports: [] });

    const report = await buildIssueReport('');

    expect(report.content).toContain('Generated: ');
    expect(report.content).toContain('(none captured)');
    expect(report.recipient).toBe(reportRecipient());
  });
});

describe('sendIssueReport', () => {
  it('hands the built report to the email adapter', async () => {
    const { started } = await sendIssueReport('crash on import');
    expect(started).toBe(true);
    expect(composeReportEmail).toHaveBeenCalledTimes(1);
    const sent = composeReportEmail.mock.calls[0]?.[0];
    expect(sent?.recipient).toBe('alphariansamuel@gmail.com');
    expect(sent?.content).toContain('Tester note: crash on import');
  });

  it('clears both crash logs only when the email app actually opened', async () => {
    recordCrash({ kind: 'window', message: 'will be cleared' });
    expect(readCrashes()).toHaveLength(1);

    await sendIssueReport('clears on success');

    expect(clearNativeCrashes).toHaveBeenCalledTimes(1);
    expect(readCrashes()).toHaveLength(0);

    composeReportEmail.mockResolvedValueOnce({ started: false });
    recordCrash({ kind: 'window', message: 'kept on failure' });
    const failed = await sendIssueReport('nothing opened');
    expect(failed.started).toBe(false);
    expect(clearNativeCrashes).toHaveBeenCalledTimes(1);
    expect(readCrashes()).toHaveLength(1);
  });
});
