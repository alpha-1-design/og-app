import { getPlatform } from '../platform/runtime';
import { deviceScanner } from '../platform/capacitor/deviceScanner';
import { useLibraryStore } from '../store/useLibraryStore';
import type { OgItem } from '../types/OgItem';

const SAVE_CHUNK = 400;
const AUTO_SCAN_KEY = 'og.autoScanAt';
const AUTO_SCAN_INTERVAL_MS = 5 * 60_000;

/** One scan pass is shared by every caller so two screens never hash the library twice. */
let scanInFlight: Promise<number> | null = null;

export interface ScanProgress {
  phase: string;
  count: number;
}

const progressListeners = new Set<(progress: ScanProgress) => void>();

/** Subscribes to live scan counts; returns an unsubscribe function. */
export function onScanProgress(listener: (progress: ScanProgress) => void): () => void {
  progressListeners.add(listener);
  return () => {
    progressListeners.delete(listener);
  };
}

async function saveItems(items: OgItem[]): Promise<number> {
  const store = useLibraryStore.getState();
  for (let index = 0; index < items.length; index += SAVE_CHUNK) {
    await store.upsertItems(items.slice(index, index + SAVE_CHUNK));
  }
  return items.length;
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
    for (const listener of progressListeners) listener({ phase, count: peak });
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
      return await saveItems([...media, ...documents]);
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
