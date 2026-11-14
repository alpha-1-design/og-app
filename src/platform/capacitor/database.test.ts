import { describe, expect, it, vi } from 'vitest';
import type { DatabaseApi } from '../index';
import { CapacitorDatabase } from './database';

describe('CapacitorDatabase', () => {
  it('uses the app-local database adapter for persisted library data', async () => {
    const database: DatabaseApi = {
      get: vi.fn().mockResolvedValue({ id: 'one' }),
      put: vi.fn().mockResolvedValue(undefined),
      remove: vi.fn().mockResolvedValue(undefined),
      all: vi.fn().mockResolvedValue([{ id: 'one' }]),
    };
    const adapter = new CapacitorDatabase(database);

    await expect(adapter.get('library-items', 'one')).resolves.toEqual({ id: 'one' });
    await adapter.put('media-organizations', { id: 'focus' });
    await adapter.remove('media-organizations', 'focus');
    await expect(adapter.all('library-items')).resolves.toEqual([{ id: 'one' }]);

    expect(database.get).toHaveBeenCalledWith('library-items', 'one');
    expect(database.put).toHaveBeenCalledWith('media-organizations', { id: 'focus' });
    expect(database.remove).toHaveBeenCalledWith('media-organizations', 'focus');
    expect(database.all).toHaveBeenCalledWith('library-items');
  });
});
