import { describe, expect, it } from 'vitest';
import type { DatabaseApi } from '../../../platform';
import type { OgItem } from '../../../types/OgItem';
import { createDatabaseNotesStorage, createNotesDataSource, MemoryNotesStorage } from '../notesDataSource';

class MemoryDatabase implements DatabaseApi {
  private stores = new Map<string, Map<string, unknown>>();

  async get<T>(store: string, id: string): Promise<T | undefined> {
    return this.stores.get(store)?.get(id) as T | undefined;
  }

  async put<T>(store: string, value: T): Promise<void> {
    const map = this.stores.get(store) ?? new Map<string, unknown>();
    map.set('all', value);
    this.stores.set(store, map);
  }

  async remove(store: string, id: string): Promise<void> {
    this.stores.get(store)?.delete(id);
  }

  async all<T>(store: string): Promise<T[]> {
    return [...(this.stores.get(store)?.values() ?? [])] as T[];
  }
}

describe('MemoryNotesStorage', () => {
  it('round-trips items', async () => {
    const storage = new MemoryNotesStorage();
    await storage.persist([{ id: 'a' } as OgItem]);
    expect(await storage.load()).toEqual([{ id: 'a' }]);
  });
});

describe('createNotesDataSource', () => {
  it('seeds a welcome note on first load only', async () => {
    const storage = new MemoryNotesStorage();
    const first = createNotesDataSource({ storage });
    const seeded = await first.list();
    expect(seeded).toHaveLength(1);
    expect(seeded[0].title).toBe('Welcome to oG');
    expect(seeded[0].tags).toEqual(['tags', 'welcome', 'og']);

    await first.remove(seeded[0].id);
    expect(await first.list()).toHaveLength(0);

    const second = createNotesDataSource({ storage });
    expect(await second.list()).toHaveLength(0);
  });

  it('creates, updates and removes notes', async () => {
    let now = 1_000_000;
    const source = createNotesDataSource({ seedWelcome: false, now: () => now });
    const note = await source.create({ body: '# Hello\n\n- [ ] task #work' });
    expect(note.title).toBe('Hello');
    expect(note.tags).toEqual(['work']);

    now += 500;
    const updated = await source.update(note.id, { body: 'changed #life', pinned: true });
    expect(updated.tags).toEqual(['life']);
    expect(updated.flags.pinned).toBe(true);
    expect(updated.modifiedAt).toBeGreaterThan(note.modifiedAt);

    expect((await source.get(note.id))?.title).toBe('Hello');
    await source.remove(note.id);
    expect(await source.get(note.id)).toBeUndefined();
  });

  it('persists through a database storage adapter', async () => {
    const database = new MemoryDatabase();
    const storage = createDatabaseNotesStorage(database);
    const source = createNotesDataSource({ storage, seedWelcome: false });
    const note = await source.create({ body: 'persisted' });

    const reloaded = createNotesDataSource({ storage, seedWelcome: false });
    const items = await reloaded.list();
    expect(items.map((item) => item.id)).toEqual([note.id]);
    expect(items[0].metadata.body).toBe('persisted');
  });
});
