import { describe, expect, it } from 'vitest';
import type { OgItem } from '../../types/OgItem';
import { ALLOWED_FOLDER_VOLUME, INTERNAL_VOLUME, type StorageVolumeInfo } from '../../types/StorageVolume';
import {
  buildFolderTree,
  countByVolume,
  matchesFolder,
  normalizeStorageVolumes,
  volumeIdOf,
  volumeLabelOf,
  volumesForItems,
} from '../storageVolumes';

const item = (id: string, metadata: Record<string, unknown> = {}): OgItem => ({
  id,
  kind: 'document',
  title: id,
  mime: 'text/plain',
  size: 10,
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
  state: 'mounted',
  isPrimary: false,
};

describe('storage volumes', () => {
  it('normalizes native replies and keeps an internal fallback', () => {
    const result = normalizeStorageVolumes({ volumes: [sdCard, { id: '' }, null] });
    expect(result.map((volume) => volume.id)).toEqual(['internal', '1234-ABCD']);
    expect(result[1]).toMatchObject({ label: 'SD card', kind: 'sd', state: 'mounted', isPrimary: false });
  });

  it('keeps native capacity readings on the volume', () => {
    const result = normalizeStorageVolumes({
      volumes: [{ ...sdCard, totalBytes: 100, freeBytes: 30, usedBytes: 70 }],
    });
    expect(result.find((volume) => volume.id === sdCard.id)).toMatchObject({
      totalBytes: 100,
      freeBytes: 30,
      usedBytes: 70,
    });
  });

  it('maps legacy volume names to stable ids', () => {
    expect(volumeIdOf(item('a', { volume: 'external_primary' }))).toBe('internal');
    expect(volumeIdOf(item('b', { volume: '1234-ABCD' }))).toBe('1234-ABCD');
    expect(volumeIdOf(item('c', { source: 'documentTree' }))).toBe('allowed-folder');
    expect(volumeIdOf(item('d'))).toBe('internal');
  });

  it('adds an allowed-folder chip only when the library has one', () => {
    expect(volumesForItems([item('a')], [INTERNAL_VOLUME]).some((v) => v.id === 'allowed-folder')).toBe(false);
    const withSaf = volumesForItems([item('a', { source: 'documentTree' })], [INTERNAL_VOLUME]);
    expect(withSaf.some((v) => v.id === ALLOWED_FOLDER_VOLUME.id)).toBe(true);
  });

  it('labels items from friendly volume names, not UUIDs', () => {
    expect(volumeLabelOf(item('a', { volume: '1234-ABCD' }), [sdCard])).toBe('SD card');
    expect(volumeLabelOf(item('b', { volume: 'external_primary' }), [INTERNAL_VOLUME])).toBe('Internal storage');
  });

  it('counts items by location', () => {
    const counts = countByVolume(
      [item('a'), item('b', { volume: '1234-ABCD' }), item('c', { volume: '1234-ABCD' })],
      [INTERNAL_VOLUME, sdCard],
    );
    expect(counts.find((v) => v.id === 'internal')?.count).toBe(1);
    expect(counts.find((v) => v.id === '1234-ABCD')?.count).toBe(2);
  });

  it('selecting a parent folder includes descendants', () => {
    expect(matchesFolder(item('a', { relativePath: 'Music/Slow Light/01.mp3' }), 'Music')).toBe(true);
    expect(matchesFolder(item('b', { relativePath: 'Downloads/a.pdf' }), 'Music')).toBe(false);
  });

  it('builds a folder tree with descendant counts', () => {
    const tree = buildFolderTree([
      item('a', { relativePath: 'Music/Slow Light/01.mp3' }),
      item('b', { relativePath: 'Music/Slow Light/02.mp3' }),
      item('c', { relativePath: 'Download/a.pdf' }),
    ]);
    expect(tree.find((node) => node.name === 'Music')?.count).toBe(2);
    expect(tree.find((node) => node.name === 'Music')?.children[0].count).toBe(2);
  });
});
