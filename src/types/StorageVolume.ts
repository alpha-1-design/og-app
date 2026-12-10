export type VolumeKind = 'internal' | 'sd' | 'allowed-folder' | 'unknown';
export type VolumeState = 'mounted' | 'unmounted' | 'unreadable' | 'permission-needed';

/** A storage location OG can read, named for people rather than by UUID. */
export interface StorageVolumeInfo {
  id: string;
  label: string;
  kind: VolumeKind;
  state: VolumeState;
  rootPath?: string;
  description?: string;
  isPrimary: boolean;
  /** Physical capacity from Android StatFs; absent in the browser and on denied paths. */
  totalBytes?: number;
  /** Space currently available on the volume. */
  freeBytes?: number;
  /** totalBytes - freeBytes, calculated by the native bridge. */
  usedBytes?: number;
}

export const INTERNAL_VOLUME_ID = 'internal';
export const ALLOWED_FOLDER_VOLUME_ID = 'allowed-folder';

export const INTERNAL_VOLUME: StorageVolumeInfo = {
  id: INTERNAL_VOLUME_ID,
  label: 'Internal storage',
  kind: 'internal',
  state: 'mounted',
  isPrimary: true,
};

export const ALLOWED_FOLDER_VOLUME: StorageVolumeInfo = {
  id: ALLOWED_FOLDER_VOLUME_ID,
  label: 'Allowed folders',
  kind: 'allowed-folder',
  state: 'mounted',
  isPrimary: false,
};
