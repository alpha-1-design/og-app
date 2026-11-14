import type { DatabaseApi } from '../platform';
import { getPlatform } from '../platform/runtime';
import type { MediaOrganization } from '../types/MediaOrganization';

export const MEDIA_ORGANIZATION_STORE = 'media-organizations';

export function loadMediaOrganizations(database: DatabaseApi = getPlatform().database): Promise<MediaOrganization[]> {
  return database.all<MediaOrganization>(MEDIA_ORGANIZATION_STORE);
}

export function saveMediaOrganization(organization: MediaOrganization, database: DatabaseApi = getPlatform().database): Promise<void> {
  return database.put(MEDIA_ORGANIZATION_STORE, organization);
}

export function removeMediaOrganization(id: string, database: DatabaseApi = getPlatform().database): Promise<void> {
  return database.remove(MEDIA_ORGANIZATION_STORE, id);
}
