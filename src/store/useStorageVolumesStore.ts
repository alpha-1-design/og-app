import { create } from 'zustand';
import { deviceScanner } from '../platform/capacitor/deviceScanner';
import { INTERNAL_VOLUME, type StorageVolumeInfo } from '../types/StorageVolume';

interface StorageVolumesState {
  volumes: StorageVolumeInfo[];
  loaded: boolean;
  /** First load is cached; SD-card events call refresh instead. */
  load: (force?: boolean) => Promise<void>;
  refresh: () => Promise<void>;
}

export const useStorageVolumesStore = create<StorageVolumesState>((set, get) => ({
  volumes: [INTERNAL_VOLUME],
  loaded: false,
  load: async (force = false) => {
    if (get().loaded && !force) return;
    const fallback = get().loaded ? get().volumes : [INTERNAL_VOLUME];
    try {
      const volumes = await deviceScanner.listStorageVolumes();
      set({ volumes: volumes.length > 0 ? volumes : fallback, loaded: true });
    } catch {
      // Keep the last honest snapshot when a native refresh fails.
      set({ volumes: fallback, loaded: true });
    }
  },
  refresh: () => get().load(true),
}));
