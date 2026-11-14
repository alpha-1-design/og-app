import { describe, expect, it, vi } from 'vitest';
import type { OgItem } from '../../types/OgItem';
import { createLibraryStore } from '../useLibraryStore';

function makeItem(id: string, title = id): OgItem {
  return {
    id,
    kind: 'note',
    title,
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
}

describe('useLibraryStore', () => {
  it('initializes once when calls overlap and keeps items in sync with CRUD', async () => {
    const item = makeItem('one');
    let resolveLoad!: (items: OgItem[]) => void;
    const load = vi.fn(() => new Promise<OgItem[]>((resolve) => (resolveLoad = resolve)));
    const upsert = vi.fn().mockResolvedValue(undefined);
    const remove = vi.fn().mockResolvedValue(undefined);
    const store = createLibraryStore({ load, upsert, remove });

    const first = store.getState().initialize();
    const second = store.getState().initialize();
    expect(store.getState().loading).toBe(true);
    expect(first).toBe(second);

    await Promise.resolve();
    resolveLoad([item]);
    await first;
    expect(store.getState()).toMatchObject({ items: [item], initialized: true, loading: false });
    await store.getState().initialize();
    expect(load).toHaveBeenCalledTimes(1);

    const updated = makeItem('one', 'Updated');
    await store.getState().upsertItem(updated);
    await store.getState().upsertItem(makeItem('two'));
    expect(store.getState().items).toEqual([updated, makeItem('two')]);

    await store.getState().removeItem('one');
    expect(store.getState().items).toEqual([makeItem('two')]);
    expect(upsert).toHaveBeenCalledTimes(2);
    expect(remove).toHaveBeenCalledWith('one');
  });

  it('records initialization failures and allows retry', async () => {
    const item = makeItem('one');
    const load = vi.fn().mockRejectedValueOnce(new Error('read failed')).mockResolvedValueOnce([item]);
    const store = createLibraryStore({ load, upsert: vi.fn(), remove: vi.fn() });

    await expect(store.getState().initialize()).rejects.toThrow('read failed');
    expect(store.getState()).toMatchObject({ initialized: false, loading: false, error: 'read failed' });

    await store.getState().initialize();
    expect(store.getState()).toMatchObject({ items: [item], initialized: true, error: null });
  });

  it('rejects failed writes without changing items and exposes the error', async () => {
    const item = makeItem('one');
    const failure = new Error('write failed');
    const store = createLibraryStore({
      load: vi.fn().mockResolvedValue([item]),
      upsert: vi.fn().mockRejectedValue(failure),
      remove: vi.fn().mockRejectedValue(failure),
    });
    await store.getState().initialize();

    await expect(store.getState().upsertItem(makeItem('two'))).rejects.toBe(failure);
    expect(store.getState()).toMatchObject({ items: [item], error: 'write failed' });

    await expect(store.getState().removeItem('one')).rejects.toBe(failure);
    expect(store.getState()).toMatchObject({ items: [item], error: 'write failed' });
  });
});
