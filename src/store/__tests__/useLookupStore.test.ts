import { beforeEach, describe, expect, it } from 'vitest';
import type { DatabaseApi } from '../../platform';
import { createLookupStore, onlineLookupEnabled } from '../useLookupStore';

function memoryDatabase(): DatabaseApi {
  const records = new Map<string, unknown>();
  return {
    async get(store, id) {
      return records.get(`${store}/${id}`) as never;
    },
    async put(store, value: unknown) {
      const record = value as { id?: unknown };
      if (typeof record.id !== 'string') throw new TypeError('Record must have an id');
      records.set(`${store}/${record.id}`, value);
    },
    async remove(store, id) {
      records.delete(`${store}/${id}`);
    },
    async all<T>(store: string) {
      return [...records.entries()].filter(([key]) => key.startsWith(`${store}/`)).map(([, value]) => value as T);
    },
  };
}

describe('useLookupStore', () => {
  beforeEach(() => localStorage.clear());

  it('keeps lookups off until the user turns them on', async () => {
    const database = memoryDatabase();
    const lookup = createLookupStore(database);
    await lookup.getState().load();
    expect(lookup.getState().onlineLookup).toBe(false);
    expect(onlineLookupEnabled()).toBe(false);

    await lookup.getState().setOnlineLookup(true);
    expect(onlineLookupEnabled()).toBe(true);

    const restored = createLookupStore(database);
    await restored.getState().load();
    expect(restored.getState().onlineLookup).toBe(true);
  });
});
