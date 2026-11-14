import { describe, expect, it } from 'vitest';
import type { DatabaseApi } from '../../platform';
import { createProfileStore } from '../useProfileStore';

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

describe('useProfileStore', () => {
  it('persists a selected avatar and display name locally', async () => {
    const database = memoryDatabase();
    const profileStore = createProfileStore(database);
    await profileStore.getState().load();
    await profileStore.getState().save('  Rowan  ', 'moss');

    expect(profileStore.getState().profile).toMatchObject({ displayName: 'Rowan', avatarId: 'moss' });

    const restoredStore = createProfileStore(database);
    await restoredStore.getState().load();
    expect(restoredStore.getState().profile).toMatchObject({ displayName: 'Rowan', avatarId: 'moss' });
  });

  it('surfaces invalid stored profiles instead of silently replacing them', async () => {
    const database = memoryDatabase();
    await database.put('app-settings', { id: 'local-profile', displayName: 'Rowan', avatarId: 'unknown' });
    const profileStore = createProfileStore(database);

    await expect(profileStore.getState().load()).rejects.toThrow('Saved profile data is invalid.');
    expect(profileStore.getState().error).toBe('Saved profile data is invalid.');
  });
});
