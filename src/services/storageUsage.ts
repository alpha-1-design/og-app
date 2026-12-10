import type { OgItem } from '../types/OgItem';
import type { StorageVolumeInfo } from '../types/StorageVolume';
import { volumeIdOf, volumesForItems } from './storageVolumes';

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${new Intl.NumberFormat(undefined, { maximumFractionDigits: value < 10 && unit > 0 ? 1 : 0 }).format(value)} ${units[unit]}`;
}

/** Hidden items and notes deleted through the editor both count as trash. */
export function isTrashedItem(item: OgItem): boolean {
  return item.flags.hidden || typeof item.metadata.deletedAt === 'number';
}

export interface VolumeUsage {
  volume: StorageVolumeInfo;
  count: number;
  indexedBytes: number;
  largest: OgItem[];
}

/** Indexed footprint per real device location, including an unmounted SD card. */
export function buildVolumeUsage(items: OgItem[], volumes: StorageVolumeInfo[]): VolumeUsage[] {
  const live = items.filter((item) => !isTrashedItem(item) && !item.flags.vault);
  return volumesForItems(live, volumes).map((volume) => {
    const members = live.filter((item) => volumeIdOf(item) === volume.id);
    return {
      volume,
      count: members.length,
      indexedBytes: members.reduce((sum, item) => sum + Math.max(0, item.size), 0),
      largest: [...members].sort((left, right) => right.size - left.size).slice(0, 3),
    };
  }).filter((entry) => entry.count > 0 || entry.volume.kind !== 'allowed-folder');
}

/** Physical used percentage, when the native bridge could read the volume. */
export function volumeUsedPercent(volume: StorageVolumeInfo): number | null {
  if (!volume.totalBytes || volume.totalBytes <= 0) return null;
  const used = volume.usedBytes ?? Math.max(0, volume.totalBytes - (volume.freeBytes ?? 0));
  return Math.max(0, Math.min(100, (used / volume.totalBytes) * 100));
}
