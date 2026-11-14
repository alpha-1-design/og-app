import { describe, expect, it, vi } from 'vitest';
import type { DatabaseApi } from '../../platform';
import type { MediaOrganization } from '../../types/MediaOrganization';
import { loadMediaOrganizations, MEDIA_ORGANIZATION_STORE, removeMediaOrganization, saveMediaOrganization } from '../mediaOrganizationStorage';

describe('mediaOrganizationStorage', () => {
  it('stores personal organization definitions in the local database', async () => {
    const organization: MediaOrganization = {
      id: 'media-space',
      name: 'Quiet evenings',
      kind: 'space',
      createdAt: 1,
    };
    const database: DatabaseApi = {
      get: vi.fn(),
      put: vi.fn().mockResolvedValue(undefined),
      remove: vi.fn().mockResolvedValue(undefined),
      all: vi.fn().mockResolvedValue([organization]),
    };

    await expect(loadMediaOrganizations(database)).resolves.toEqual([organization]);
    await saveMediaOrganization(organization, database);
    await removeMediaOrganization(organization.id, database);

    expect(database.all).toHaveBeenCalledWith(MEDIA_ORGANIZATION_STORE);
    expect(database.put).toHaveBeenCalledWith(MEDIA_ORGANIZATION_STORE, organization);
    expect(database.remove).toHaveBeenCalledWith(MEDIA_ORGANIZATION_STORE, organization.id);
  });
});
