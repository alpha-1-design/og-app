import { beforeEach, describe, expect, it } from 'vitest';
import type { DatabaseApi } from '../../platform';
import { THEME_MIRROR_KEY, createAppearanceStore } from '../useAppearanceStore';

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
  beforeEach(() => localStorage.clear());

  it('restores and saves a selected theme', async () => {
    const database = memoryDatabase();
    const appearance = createAppearanceStore(database);
    await appearance.getState().load();
    expect(appearance.getState().theme).toBe('dark');

    await appearance.getState().saveTheme('oled');

    const restored = createAppearanceStore(database);
    await restored.getState().load();
    expect(restored.getState().theme).toBe('oled');
  });

  it('restores a saved cover style without losing the theme', async () => {
    const database = memoryDatabase();
    const appearance = createAppearanceStore(database);
    await appearance.getState().load();
    await appearance.getState().saveTheme('oled');
    await appearance.getState().saveCoverStyle('riso');

    const restored = createAppearanceStore(database);
    await restored.getState().load();
    expect(restored.getState().theme).toBe('oled');
    expect(restored.getState().coverStyle).toBe('riso');
  });

  it('uses the default cover style for older appearance records', async () => {
    const database = memoryDatabase();
    await database.put('app-settings', { id: 'appearance', theme: 'light' });
    const appearance = createAppearanceStore(database);
    await appearance.getState().load();
    expect(appearance.getState().coverStyle).toBe('galaxy');
  });

  it('answers the saved theme from the mirror before the database is read', async () => {
    await createAppearanceStore(memoryDatabase()).getState().saveTheme('dark');
    expect(localStorage.getItem(THEME_MIRROR_KEY)).toBe('dark');

    // A cold start builds the store before any database read finishes.
    expect(createAppearanceStore(memoryDatabase()).getState().theme).toBe('dark');
  });

  it('mirrors the resolved theme when nothing is saved yet', async () => {
    const database = memoryDatabase();
    await createAppearanceStore(database).getState().load();

    expect(localStorage.getItem(THEME_MIRROR_KEY)).toBe('dark');
  });

  it('surfaces invalid saved appearance data', async () => {
    const database = memoryDatabase();
    await database.put('app-settings', { id: 'appearance', theme: 'neon' });
    const appearance = createAppearanceStore(database);

    await expect(appearance.getState().load()).rejects.toThrow('Saved appearance settings are invalid.');
    expect(appearance.getState().error).toBe('Saved appearance settings are invalid.');
  });
});
