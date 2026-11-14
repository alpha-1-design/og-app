import { describe, expect, it } from 'vitest';
import type { DatabaseApi } from '../../platform';
import { createKeyboardStore } from '../useKeyboardStore';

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

describe('useKeyboardStore', () => {
  it('restores and persists keyboard preferences', async () => {
    const database = memoryDatabase();
    const keyboard = createKeyboardStore(database);
    await keyboard.getState().load();
    expect(keyboard.getState().keyboard.enabled).toBe(false);

    await keyboard.getState().update({ enabled: true, side: 'right', keySize: 'compact' });

    const restored = createKeyboardStore(database);
    await restored.getState().load();
    expect(restored.getState().keyboard).toMatchObject({ enabled: true, side: 'right', keySize: 'compact' });
  });

  it('surfaces invalid saved keyboard data', async () => {
    const database = memoryDatabase();
    await database.put('app-settings', { id: 'local-keyboard', enabled: 'yes' });
    const keyboard = createKeyboardStore(database);

    await expect(keyboard.getState().load()).rejects.toThrow('Saved keyboard settings are invalid.');
  });
});
