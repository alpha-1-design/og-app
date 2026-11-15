import { getPlatform } from '../platform/runtime';
import { deviceScanner } from '../platform/capacitor/deviceScanner';
import { useLibraryStore } from '../store/useLibraryStore';
import type { OgItem } from '../types/OgItem';

const SAVE_CHUNK = 400;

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

export async function scanDeviceLibrary(): Promise<number> {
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
}

export async function addDocumentFolder(): Promise<number> {
  requireAndroid();
  const { added } = await deviceScanner.chooseDocumentFolder();
  if (!added) return 0;
  const { items } = await deviceScanner.scanDocuments();
  return saveItems(items);
}
