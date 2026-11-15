import type { DatabaseApi } from '../platform';
import { getPlatform } from '../platform/runtime';
import type { OgItem } from '../types/OgItem';

export const LIBRARY_ITEM_STORE = 'library-items';

export function loadLibraryItems(database: DatabaseApi = getPlatform().database): Promise<OgItem[]> {
  return database.all<OgItem>(LIBRARY_ITEM_STORE);
}

export function upsertLibraryItem(item: OgItem, database: DatabaseApi = getPlatform().database): Promise<void> {
  return database.put(LIBRARY_ITEM_STORE, item);
}

export async function upsertLibraryItems(items: OgItem[], database: DatabaseApi = getPlatform().database): Promise<void> {
  if (items.length === 0) return;
  if (database.putMany) {
    await database.putMany(LIBRARY_ITEM_STORE, items);
    return;
  }
  for (const item of items) await database.put(LIBRARY_ITEM_STORE, item);
}

export function removeLibraryItem(id: string, database: DatabaseApi = getPlatform().database): Promise<void> {
  return database.remove(LIBRARY_ITEM_STORE, id);
}
