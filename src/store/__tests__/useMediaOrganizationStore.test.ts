import { describe, expect, it, vi } from 'vitest';
import type { MediaOrganization } from '../../types/MediaOrganization';
import { createMediaOrganizationStore } from '../useMediaOrganizationStore';

describe('useMediaOrganizationStore', () => {
  it('loads local definitions, creates user-named spaces, and removes them', async () => {
    const saved: MediaOrganization[] = [];
    const store = createMediaOrganizationStore({
      load: vi.fn().mockResolvedValue([]),
      save: vi.fn(async (organization) => { saved.push(organization); }),
      remove: vi.fn(async (id) => {
        const index = saved.findIndex((organization) => organization.id === id);
        if (index >= 0) saved.splice(index, 1);
      }),
    });

    await store.getState().initialize();
    const space = await store.getState().create('Weekend listening', 'space');
    const category = await store.getState().create('Ambient', 'category');
    expect(store.getState().organizations).toEqual([space, category]);
    expect(saved).toEqual([space, category]);

    await expect(store.getState().create(' ambient ', 'category')).rejects.toThrow('already exists');
    await store.getState().remove(space.id);
    expect(store.getState().organizations).toEqual([category]);
    expect(saved).toEqual([category]);
  });

  it('retains the current collection if saving fails', async () => {
    const store = createMediaOrganizationStore({
      load: vi.fn().mockResolvedValue([]),
      save: vi.fn().mockRejectedValue(new Error('disk full')),
      remove: vi.fn(),
    });
    await store.getState().initialize();
    await expect(store.getState().create('Favorites', 'collection')).rejects.toThrow('disk full');
    expect(store.getState()).toMatchObject({ organizations: [], error: 'disk full' });
  });
});
