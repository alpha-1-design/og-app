import { getPlatform } from '../platform/runtime';
import { deviceScanner } from '../platform/capacitor/deviceScanner';
import { useLibraryStore } from '../store/useLibraryStore';
import type { OgItem } from '../types/OgItem';

const SAVE_CHUNK = 400;
const AUTO_SCAN_KEY = 'og.autoScanAt';
const AUTO_SCAN_INTERVAL_MS = 5 * 60_000;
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
      const [{ items: media }, { items: documents }] = await Promise.all([
        deviceScanner.scanMedia(),
        deviceScanner.scanDocuments(),
      ]);
      const newItems = [...media, ...documents];
      const existingIds = new Set(useLibraryStore.getState().items.map((item) => item.id));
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
export function autoDiscoverLibrary(): Promise<number> {
  if (getPlatform().kind !== 'capacitor') return Promise.resolve(0);
  // A scan already running (e.g. the Files screen opening) is the refresh; join it.
  if (scanInFlight) return scanInFlight;
  const now = Date.now();
  let last = 0;
  try {
    last = Number(window.sessionStorage.getItem(AUTO_SCAN_KEY) ?? 0) || 0;
  } catch {
    /* private mode can block session storage */
  }
  if (now - last < AUTO_SCAN_INTERVAL_MS) return Promise.resolve(0);
  try {
    window.sessionStorage.setItem(AUTO_SCAN_KEY, String(now));
  } catch {
    /* the in-flight promise still prevents duplicate scans */
  }
  return scanDeviceLibrary();
}

export async function addDocumentFolder(): Promise<number> {
  requireAndroid();
  const { added } = await deviceScanner.chooseDocumentFolder();
  if (!added) return 0;
  const { items } = await deviceScanner.scanDocuments();
  return saveItems(items);
}
