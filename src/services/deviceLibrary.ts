import { getPlatform } from '../platform/runtime';
import { deviceScanner } from '../platform/capacitor/deviceScanner';
import { mergeDeviceScans } from './discovery/scanMerge';
import { useLibraryStore } from '../store/useLibraryStore';
import type { OgItem } from '../types/OgItem';

const SAVE_CHUNK = 400;
const AUTO_SCAN_KEY = 'og.autoScanAt';
// Cold starts used to rescan the whole device because the "last scanned" mark
// lived in sessionStorage, which Android clears when the process dies. Two
// minutes is short enough that a download or a new recording shows up when the
// user comes back, and a rescan only writes new or changed rows.
const AUTO_SCAN_INTERVAL_MS = 2 * 60_000;

function readAutoScanAt(): number {
  for (const store of [window.sessionStorage, window.localStorage]) {
    try {
      const value = Number(store.getItem(AUTO_SCAN_KEY) ?? 0) || 0;
      if (value > 0) return value;
    } catch {
      // Private mode can block either store; the other one may still answer.
    }
  }
  return 0;
}

function writeAutoScanAt(now: number): void {
  for (const store of [window.sessionStorage, window.localStorage]) {
    try {
      store.setItem(AUTO_SCAN_KEY, String(now));
    } catch {
      // The in-flight promise still prevents duplicate scans in this session.
    }
  }
}
const PENDING_DOWNLOADS_KEY = 'og.pendingDownloads';

/** One scan pass is shared by every caller so two screens never hash the library twice. */
let scanInFlight: Promise<number> | null = null;

export interface ScanProgress {
  phase: string;
  count: number;
}

const progressListeners = new Set<(progress: ScanProgress) => void>();
const downloadListeners = new Set<(items: OgItem[]) => void>();

export function onDiscoveredDownloads(listener: (items: OgItem[]) => void): () => void {
  downloadListeners.add(listener);
  try {
    const pending: unknown = JSON.parse(window.localStorage.getItem(PENDING_DOWNLOADS_KEY) ?? '[]');
    const items = Array.isArray(pending) ? pending as OgItem[] : [];
    if (items.length > 0) {
      window.localStorage.removeItem(PENDING_DOWNLOADS_KEY);
      listener(items);
    }
  } catch {
    /* pending notification state is optional */
  }
  return () => downloadListeners.delete(listener);
}

/** Subscribes to live scan counts; returns an unsubscribe function. */
export function onScanProgress(listener: (progress: ScanProgress) => void): () => void {
  progressListeners.add(listener);
  return () => {
    progressListeners.delete(listener);
  };
}

function changedSinceScan(previous: OgItem, scanned: OgItem): boolean {
  if (previous.modifiedAt !== scanned.modifiedAt) return true;
  if (previous.size !== scanned.size) return true;
  if (previous.title !== scanned.title) return true;
  if (previous.kind !== scanned.kind) return true;
  if (previous.mime !== scanned.mime) return true;
  if (previous.sourcePath !== scanned.sourcePath) return true;
  if (previous.metadata.relativePath !== scanned.metadata.relativePath) return true;
  if (previous.metadata.volume !== scanned.metadata.volume) return true;
  return false;
}

async function saveItems(items: OgItem[]): Promise<number> {
  const store = useLibraryStore.getState();
  // A rescan mostly returns the files we already have. Writing every row back
  // was the reason opening Files felt heavy on a library of thousands, so only
  // new or actually changed items reach the database.
  const existing = new Map(store.items.map((item) => [item.id, item]));
  const merged = items.map((item) => {
    const previous = existing.get(item.id);
    // Rescans can come back without artwork or a duration the library already
    // knows; carrying those forward keeps list timelines from resetting to 0.
    const carried: Record<string, unknown> = {};
    if (previous?.metadata.artwork && !item.metadata.artwork) carried.artwork = previous.metadata.artwork;
    const previousDuration = previous?.metadata.duration;
    if (typeof previousDuration === 'number' && previousDuration > 0 && typeof item.metadata.duration !== 'number') {
      carried.duration = previousDuration;
    }
    const decorated = Object.keys(carried).length > 0
      ? { ...item, metadata: { ...item.metadata, ...carried } }
      : item;
    return { item: decorated, changed: !previous || changedSinceScan(previous, decorated) };
  });
  const pending = merged.filter((entry) => entry.changed).map((entry) => entry.item);
  for (let index = 0; index < pending.length; index += SAVE_CHUNK) {
    await store.upsertItems(pending.slice(index, index + SAVE_CHUNK));
  }
  return merged.length;
}

function requireAndroid(): void {
  if (getPlatform().kind !== 'capacitor') {
    throw new Error('Device scanning is available in the Android app.');
  }
}

function forwardProgress(): () => void {
  // Media and documents scan in parallel behind one native executor, so the
  // reported count can dip; only ever move forwards.
  let peak = 0;
  return deviceScanner.onScanProgress(({ phase, count }) => {
    peak = Math.max(peak, count);
    for (const listener of progressListeners) {
      try { listener({ phase, count: peak }); } catch { /* scan progress observers are best-effort */ }
    }
  });
}

export function scanDeviceLibrary(): Promise<number> {
  if (scanInFlight) return scanInFlight;
  const run = (async () => {
    requireAndroid();
    const stopProgress = forwardProgress();
    try {
      const allFilesAccess = await deviceScanner.hasAllFilesAccess();
      const [{ items: media }, other] = await Promise.all([
        deviceScanner.scanMedia(),
        allFilesAccess ? deviceScanner.scanAllFiles() : deviceScanner.scanDocuments(),
      ]);
      const merged = allFilesAccess ? mergeDeviceScans(media, other.items) : [...media, ...other.items];
      const existingItems = useLibraryStore.getState().items;
      // Vault items keep their file on the device. A scan must never re-add a
      // plaintext twin of private content to the normal library, so anything that
      // matches a vaulted item by name and size stays out of the scan.
      const privateKeys = new Set(
        existingItems
          .filter((item) => item.flags.vault)
          .map((item) => `${item.title.trim().toLowerCase()}|${item.size}`),
      );
      const newItems = privateKeys.size === 0
        ? merged
        : merged.filter((item) => !privateKeys.has(`${item.title.trim().toLowerCase()}|${item.size}`));
      const existingIds = new Set(existingItems.map((item) => item.id));
      const count = await saveItems(newItems);
      if (newItems.length > 0) {
        const downloadDocs = newItems.filter((item) =>
          !item.flags.hidden
          && !item.flags.vault
          && !existingIds.has(item.id)
          && /(?:^|[\\/])downloads?(?:[\\/]|$)/i.test(String(item.metadata.relativePath ?? '')),
        );
        if (downloadDocs.length > 0) {
          const prior = (() => {
            try {
              const parsed: unknown = JSON.parse(window.localStorage.getItem('og.downloadsPrompted') ?? '[]');
              return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
            } catch { return []; }
          })();
          const prompted = new Set(prior);
          const fresh = downloadDocs.filter((item) => !prompted.has(item.id));
          if (fresh.length > 0) {
            fresh.forEach((item) => prompted.add(item.id));
            try { window.localStorage.setItem('og.downloadsPrompted', JSON.stringify([...prompted])); } catch { /* optional prompt state */ }
            if (downloadListeners.size === 0) {
              try { window.localStorage.setItem(PENDING_DOWNLOADS_KEY, JSON.stringify(fresh)); } catch { /* optional pending notification */ }
            } else {
              try { window.localStorage.removeItem(PENDING_DOWNLOADS_KEY); } catch { /* optional pending notification */ }
              for (const listener of downloadListeners) {
                try { listener(fresh); } catch { /* a screen notification must not fail the library scan */ }
              }
            }
          }
        }
      }
      return count;
    } finally {
      stopProgress();
    }
  })();
  scanInFlight = run;
  return run.finally(() => {
    if (scanInFlight === run) scanInFlight = null;
  });
}

/**
 * Refreshes media and previously granted document folders once per app session.
 * Document folders still need one-time Android permission, but after that the
 * user never has to press "scan" again.
 */
export function autoDiscoverLibrary(force = false): Promise<number> {
  if (getPlatform().kind !== 'capacitor') return Promise.resolve(0);
  // A scan already running (e.g. the Files screen opening) is the refresh; join it.
  if (scanInFlight) return scanInFlight;
  const now = Date.now();
  // SD-card mount events must not be swallowed by the routine cooldown.
  if (!force && now - readAutoScanAt() < AUTO_SCAN_INTERVAL_MS) return Promise.resolve(0);
  writeAutoScanAt(now);
  return scanDeviceLibrary();
}

export interface DocumentFolderScan {
  cancelled: boolean;
  added: boolean;
  granted: boolean;
  folder: string | null;
  label: string | null;
  count: number;
  warnings: string[];
}

export async function addDocumentFolder(): Promise<DocumentFolderScan> {
  requireAndroid();
  // With all files access there is nothing a folder grant could add; a full rescan
  // is what the user actually wants when they tap the button.
  if (await deviceScanner.hasAllFilesAccess()) {
    const count = await scanDeviceLibrary();
    return { cancelled: false, added: false, granted: true, folder: null, label: null, count, warnings: [] };
  }
  const choice = await deviceScanner.chooseDocumentFolder();
  if (choice.cancelled) {
    return { cancelled: true, added: false, granted: false, folder: null, label: null, count: 0, warnings: [] };
  }
  if (!choice.granted) {
    return {
      cancelled: false,
      added: false,
      granted: false,
      folder: null,
      label: null,
      count: 0,
      warnings: [choice.error ?? 'Android did not grant access to that folder.'],
    };
  }
  // Rescan even when the folder was already granted: the first attempt may have
  // failed, and re-picking a folder must never be a silent no-op.
  const { items, warnings } = await deviceScanner.scanDocuments();
  await saveItems(items);
  return {
    cancelled: false,
    added: choice.added,
    granted: true,
    folder: choice.folder,
    label: choice.label,
    count: items.length,
    warnings,
  };
}
