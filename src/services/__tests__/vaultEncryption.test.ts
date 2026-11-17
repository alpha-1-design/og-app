import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseApi } from '../../platform';
import { getVaultKey, useVaultStore } from '../../store/useVaultStore';
import type { OgItem } from '../../types/OgItem';
import { LIBRARY_ITEM_STORE, loadLibraryItems, upsertLibraryItem } from '../libraryStorage';

const SECRET = 'my private diary body';
const BLOB = 'BASE64BLOBDATA==';

function memoryDatabase(seed: OgItem[] = []) {
  const records = new Map<string, OgItem>();
  for (const item of seed) records.set(item.id, structuredClone(item));

  const get = vi.fn(async <T>(_store: string, id: string): Promise<T | undefined> => records.get(id) as T | undefined);
  const put = vi.fn(async <T>(_store: string, value: T): Promise<void> => {
    const item = value as OgItem;
    records.set(item.id, structuredClone(item));
  });
  const all = vi.fn(async <T>(): Promise<T[]> =>
    [...records.values()].map((item) => structuredClone(item)) as T[],
  );

  const database: DatabaseApi = {
    get: get as DatabaseApi['get'],
    put: put as DatabaseApi['put'],
    putMany: async (_store, values) => {
      for (const value of values) await put(_store, value);
    },
    remove: vi.fn(async (_store: string, id: string) => {
      records.delete(id);
    }),
    all: all as DatabaseApi['all'],
  };

  return { database, put, all };
}

function vaultNote(): OgItem {
  return {
    id: 'v1',
    kind: 'note',
    title: 'Private',
    mime: 'text/markdown',
    size: 0,
    blobKey: null,
    sourceDevice: 'test',
    createdAt: 1,
    modifiedAt: 1,
    tags: [],
    collections: [],
    flags: { pinned: false, hidden: false, vault: true },
    metadata: { body: SECRET, description: 'secret description', data: BLOB },
  };
}

async function unlockVault(): Promise<void> {
  await useVaultStore.getState().setup('correct horse battery');
}

beforeEach(() => {
  localStorage.clear();
  useVaultStore.getState().lock();
});

describe('vault at-rest encryption', () => {
  it('writes no plaintext sensitive field to the storage adapter', async () => {
    await unlockVault();
    expect(getVaultKey()).not.toBeNull();
    const { database, put } = memoryDatabase();

    await upsertLibraryItem(vaultNote(), database);

    expect(put).toHaveBeenCalledWith(LIBRARY_ITEM_STORE, expect.any(Object));
    const stored = put.mock.calls[0][1] as OgItem;
    expect(JSON.stringify(stored)).not.toContain(SECRET);
    expect(JSON.stringify(stored)).not.toContain('secret description');
    expect(JSON.stringify(stored)).not.toContain(BLOB);
    expect(stored.metadata.__vaultEncrypted).toBe(true);
    expect(stored.metadata.encrypted).toMatchObject({ version: 1 });
    expect(stored.title).toBe('Private'); // shell fields stay usable
  });

  it('decrypts vault content back to plaintext on load with the key', async () => {
    await unlockVault();
    const { database } = memoryDatabase();
    await upsertLibraryItem(vaultNote(), database);

    const loaded = await loadLibraryItems(database);

    expect(loaded).toHaveLength(1);
    expect(loaded[0].metadata.body).toBe(SECRET);
    expect(loaded[0].metadata.description).toBe('secret description');
    expect(loaded[0].metadata.data).toBe(BLOB);
  });

  it('never exposes vault plaintext while locked', async () => {
    await unlockVault();
    const { database } = memoryDatabase();
    await upsertLibraryItem(vaultNote(), database);
    useVaultStore.getState().lock();
    expect(getVaultKey()).toBeNull();

    const loaded = await loadLibraryItems(database);

    expect(loaded).toHaveLength(1); // shell preserved for navigation
    expect(loaded[0].title).toBe('Private');
    expect(loaded[0].metadata.body).toBeUndefined();
    expect(loaded[0].metadata.description).toBeUndefined();
    expect(JSON.stringify(loaded[0].metadata)).not.toContain(SECRET);
  });

  it('migrates legacy plaintext vault items on first unlock', async () => {
    const { database, put } = memoryDatabase([vaultNote()]); // vault item at rest in plaintext
    useVaultStore.getState().lock();

    const locked = await loadLibraryItems(database);
    expect(locked[0].metadata.body).toBeUndefined();

    await unlockVault();
    const unlocked = await loadLibraryItems(database);
    expect(unlocked[0].metadata.body).toBe(SECRET);

    const persisted = put.mock.calls.at(-1)?.[1] as OgItem;
    expect(JSON.stringify(persisted)).not.toContain(SECRET);
  });

  it('leaves non-vault items untouched', async () => {
    await unlockVault();
    const { database, put } = memoryDatabase();
    const plain: OgItem = { ...vaultNote(), id: 'p1', flags: { pinned: false, hidden: false, vault: false } };

    await upsertLibraryItem(plain, database);

    expect(put.mock.calls[0][1]).toEqual(plain);
  });
});
