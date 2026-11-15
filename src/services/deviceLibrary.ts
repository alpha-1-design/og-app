import { getPlatform } from '../platform/runtime';
import { deviceScanner } from '../platform/capacitor/deviceScanner';
import { useLibraryStore } from '../store/useLibraryStore';
import type { OgItem } from '../types/OgItem';

const SAVE_CHUNK = 400;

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

export async function scanDeviceLibrary(): Promise<number> {
  requireAndroid();
  const [{ items: media }, { items: documents }] = await Promise.all([
    deviceScanner.scanMedia(),
    deviceScanner.scanDocuments(),
  ]);
  return saveItems([...media, ...documents]);
}

export async function addDocumentFolder(): Promise<number> {
  requireAndroid();
  const { added } = await deviceScanner.chooseDocumentFolder();
  if (!added) return 0;
  const { items } = await deviceScanner.scanDocuments();
  return saveItems(items);
}
