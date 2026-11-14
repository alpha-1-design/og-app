import { describe, expect, it } from 'vitest';
import type { DatabaseApi } from '../../platform';
import { createPrivacyStore } from '../usePrivacyStore';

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

describe('usePrivacyStore', () => {
  it('restores and persists the screenshot block toggle', async () => {
    const database = memoryDatabase();
    const privacy = createPrivacyStore(database);
    await privacy.getState().load();
    expect(privacy.getState().privacy.blockScreenshots).toBe(false);
    expect(privacy.getState().privacy.privateNotifications).toBe(true);

    await privacy.getState().setBlockScreenshots(true);
    await privacy.getState().setPrivateNotifications(false);

    const restored = createPrivacyStore(database);
    await restored.getState().load();
    expect(restored.getState().privacy.blockScreenshots).toBe(true);
    expect(restored.getState().privacy.privateNotifications).toBe(false);
  });

  it('surfaces invalid saved privacy data', async () => {
    const database = memoryDatabase();
    await database.put('app-settings', { id: 'local-privacy', blockScreenshots: 'yes' });
    const privacy = createPrivacyStore(database);

    await expect(privacy.getState().load()).rejects.toThrow('Saved privacy settings are invalid.');
    expect(privacy.getState().error).toBe('Saved privacy settings are invalid.');
  });
});
