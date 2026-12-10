import { describe, expect, it } from 'vitest';
import type { OgItem } from '../../types/OgItem';
import { INTERNAL_VOLUME, type StorageVolumeInfo } from '../../types/StorageVolume';
import { buildVolumeUsage, volumeUsedPercent } from '../storageUsage';

const item = (id: string, size: number, metadata: Record<string, unknown> = {}): OgItem => ({
  id,
  kind: 'document',
  title: id,
  mime: 'text/plain',
  size,
  blobKey: null,
  sourceDevice: 'android',
  createdAt: 0,
  modifiedAt: 0,
  tags: [],
  collections: [],
  flags: { pinned: false, hidden: false, vault: false },
  metadata,
});

const sdCard: StorageVolumeInfo = {
  id: '1234-ABCD',
  label: 'SD card',
  kind: 'sd',
  state: 'unmounted',
  isPrimary: false,
  totalBytes: 200,
  freeBytes: 50,
  usedBytes: 150,
};

describe('storage usage', () => {
  it('splits indexed sizes by volume and keeps unmounted cards visible', () => {
    const rows = buildVolumeUsage(
      [item('a', 20), item('b', 80, { volume: '1234-ABCD' })],
      [INTERNAL_VOLUME, sdCard],
    );
    expect(rows.find((row) => row.volume.id === 'internal')?.indexedBytes).toBe(20);
    expect(rows.find((row) => row.volume.id === sdCard.id)).toMatchObject({
      indexedBytes: 80,
      count: 1,
    });
  });

  it('excludes trashed and vault items from the live footprint', () => {
    const rows = buildVolumeUsage(
      [item('a', 10), item('b', 90, { deletedAt: 1 }), { ...item('c', 80), flags: { pinned: false, hidden: false, vault: true } }],
      [INTERNAL_VOLUME],
    );
    expect(rows[0].indexedBytes).toBe(10);
  });

  it('computes physical capacity from native totals', () => {
    expect(volumeUsedPercent(sdCard)).toBe(75);
    expect(volumeUsedPercent(INTERNAL_VOLUME)).toBeNull();
  });
});
