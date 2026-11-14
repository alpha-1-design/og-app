import { describe, expect, it } from 'vitest';
import type { DatabaseApi } from '../../platform';
import { createAppearanceStore } from '../useAppearanceStore';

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

describe('useAppearanceStore', () => {
  it('restores and saves a selected theme', async () => {
    const database = memoryDatabase();
    const appearance = createAppearanceStore(database);
    await appearance.getState().load();
    expect(appearance.getState().theme).toBe('light');

    await appearance.getState().saveTheme('oled');

    const restored = createAppearanceStore(database);
    await restored.getState().load();
    expect(restored.getState().theme).toBe('oled');
  });

  it('surfaces invalid saved appearance data', async () => {
    const database = memoryDatabase();
    await database.put('app-settings', { id: 'appearance', theme: 'neon' });
    const appearance = createAppearanceStore(database);

    await expect(appearance.getState().load()).rejects.toThrow('Saved appearance settings are invalid.');
    expect(appearance.getState().error).toBe('Saved appearance settings are invalid.');
  });
});
