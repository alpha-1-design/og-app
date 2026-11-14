import { describe, expect, it, vi } from 'vitest';
import type { DatabaseApi } from '../../platform';
import type { OgItem } from '../../types/OgItem';
import { LIBRARY_ITEM_STORE, loadLibraryItems, removeLibraryItem, upsertLibraryItem } from '../libraryStorage';

const item: OgItem = {
  id: 'item-1',
  kind: 'note',
  title: 'Note',
  mime: 'text/markdown',
  size: 0,
  blobKey: null,
  sourceDevice: 'test',
  createdAt: 1,
  modifiedAt: 1,
  tags: [],
  collections: [],
  flags: { pinned: false, hidden: false, vault: false },
  metadata: {},
};

describe('libraryStorage', () => {
  it('uses the database API and a stable store for individual item operations', async () => {
    const database: DatabaseApi = {
      get: vi.fn(),
      put: vi.fn().mockResolvedValue(undefined),
      remove: vi.fn().mockResolvedValue(undefined),
      all: vi.fn().mockResolvedValue([item]),
    };

    await expect(loadLibraryItems(database)).resolves.toEqual([item]);
    await upsertLibraryItem(item, database);
    await removeLibraryItem(item.id, database);

    expect(database.all).toHaveBeenCalledWith(LIBRARY_ITEM_STORE);
    expect(database.put).toHaveBeenCalledWith(LIBRARY_ITEM_STORE, item);
    expect(database.remove).toHaveBeenCalledWith(LIBRARY_ITEM_STORE, item.id);
  });

  it('propagates database failures', async () => {
    const failure = new Error('database unavailable');
    const database: DatabaseApi = {
      get: vi.fn(),
      put: vi.fn().mockRejectedValue(failure),
      remove: vi.fn(),
      all: vi.fn(),
    };

    await expect(upsertLibraryItem(item, database)).rejects.toBe(failure);
  });
});
