import { describe, expect, it } from 'vitest';
import type { OgItem } from '../../../types/OgItem';
import { mergeDeviceScans, scanKey } from '../scanMerge';

function item(id: string, title: string, metadata: Record<string, unknown> = {}): OgItem {
  return {
    id,
    kind: 'document',
    title,
    mime: 'application/octet-stream',
    size: 10,
    blobKey: null,
    sourceDevice: 'android',
    createdAt: 0,
    modifiedAt: 0,
    tags: [],
    collections: [],
    flags: { pinned: false, hidden: false, vault: false },
    metadata,
  };
}

describe('scanKey', () => {
  it('matches MediaStore and filesystem spellings of the same file', () => {
    const media = item('media', 'IMG_1.jpg', { relativePath: 'DCIM/Camera/' });
    const file = item('file', 'IMG_1.jpg', { relativePath: 'DCIM/Camera' });
    expect(scanKey(media)).toBe(scanKey(file));
  });

  it('uses the real file name when MediaStore replaced the title with a tag', () => {
    const track = item('media', 'Blue in Green', { relativePath: 'Music/Jazz/', fileName: 'Blue in Green.flac' });
    const file = item('file', 'Blue in Green.flac', { relativePath: 'Music/Jazz' });
    expect(scanKey(track)).toBe(scanKey(file));
  });
});

describe('mergeDeviceScans', () => {
  it('keeps MediaStore rows and adds only files it never indexed', () => {
    const media = [item('photo', 'IMG_1.jpg', { relativePath: 'DCIM/Camera/' })];
    const files = [
      item('same-photo', 'IMG_1.jpg', { relativePath: 'DCIM/Camera' }),
      item('book', 'Dune.epub', { relativePath: 'Books' }),
    ];

    const merged = mergeDeviceScans(media, files);

    expect(merged.map((entry) => entry.id)).toEqual(['photo', 'book']);
  });

  it('falls back to MediaStore when the filesystem walk finds nothing', () => {
    const media = [item('song', 'Track', { relativePath: 'Music/' })];
    expect(mergeDeviceScans(media, [])).toEqual(media);
  });
});
