import { describe, expect, it } from 'vitest';
import type { DatabaseApi } from '../../../platform';
import type { OgItem } from '../../../types/OgItem';
import { createLibraryStore } from '../../../store/useLibraryStore';
import { createLibraryNotesDataSource } from '../libraryNotesDataSource';

function createDatabase(): DatabaseApi {
  const stores = new Map<string, Map<string, unknown>>();
  return {
    async get<T>(store: string, id: string): Promise<T | undefined> {
      return stores.get(store)?.get(id) as T | undefined;
    },
    async put<T>(store: string, value: T): Promise<void> {
      const record = value as T & { id: string };
      const entries = stores.get(store) ?? new Map<string, unknown>();
      entries.set(record.id, value);
      stores.set(store, entries);
    },
    async remove(store: string, id: string): Promise<void> {
      stores.get(store)?.delete(id);
    },
    async all<T>(store: string): Promise<T[]> {
      return [...(stores.get(store)?.values() ?? [])] as T[];
    },
  };
}

function createStore(items = new Map<string, OgItem>()) {
  return createLibraryStore({
    async load() {
      return [...items.values()];
    },
    async upsert(item) {
      items.set(item.id, item);
    },
    async remove(id) {
      items.delete(id);
    },
  });
}

describe('createLibraryNotesDataSource', () => {
  it('seeds the welcome note once and persists it in the library', async () => {
    const database = createDatabase();
    const persisted = new Map<string, OgItem>();
    const first = createLibraryNotesDataSource(createStore(persisted), database);
    const seeded = await first.list();

    expect(seeded).toHaveLength(1);
    expect(seeded[0].title).toBe('Welcome to OG');

    const restarted = createLibraryNotesDataSource(createStore(persisted), database);
    await expect(restarted.list()).resolves.toEqual(seeded);
    expect(persisted.size).toBe(1);
  });

  it('creates, updates, and removes only note items through the library store', async () => {
    const persisted = new Map<string, OgItem>();
    const store = createStore(persisted);
    const notes = createLibraryNotesDataSource(store, createDatabase());
    await notes.list();

    const note = await notes.create({ title: 'Draft', body: 'first' });
    const updated = await notes.update(note.id, { body: 'second #tag' });
    expect(updated.title).toBe('Draft');
    expect(updated.tags).toEqual(['tag']);

    await notes.remove(note.id);
    expect(store.getState().items.map((item) => item.id)).not.toContain(note.id);
    expect(store.getState().items).toHaveLength(1);
  });
});
