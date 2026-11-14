import { describe, expect, it } from 'vitest';
import type { OgItem } from '../../types/OgItem';
import { groupDuplicates } from '../discovery/duplicates';

const HASH_A = 'a'.repeat(64);
const HASH_B = 'b'.repeat(64);

function item(id: string, overrides: Partial<OgItem> = {}): OgItem {
  return {
    id,
    kind: 'image',
    title: id,
    mime: 'image/jpeg',
    size: 100,
    blobKey: null,
    sourceDevice: 'test',
    createdAt: 0,
    modifiedAt: 0,
    tags: [],
    collections: [],
    flags: { pinned: false, hidden: false, vault: false },
    metadata: {},
    ...overrides,
  };
}

describe('groupDuplicates', () => {
  it('groups photos only when their full SHA-256 content hashes match', () => {
    const groups = groupDuplicates([
      item('one', { metadata: { sha256: HASH_A } }),
      item('two', { metadata: { sha256: HASH_A.toUpperCase() } }),
      item('same-name', { metadata: { sha256: HASH_B } }),
    ]);

    expect(groups).toEqual([{
      tier: 0,
      reason: 'identical-sha256',
      sha256: HASH_A,
      items: expect.arrayContaining([expect.objectContaining({ id: 'one' }), expect.objectContaining({ id: 'two' })]),
    }]);
  });

  it('never treats matching names, sizes, perceptual hashes, invalid hashes, or non-photos as exact duplicates', () => {
    expect(groupDuplicates([
      item('same-name'),
      item('same-name'),
      item('same-size', { title: 'other', metadata: { phash: '1010' } }),
      item('invalid-hash', { title: 'other', metadata: { sha256: 'not-a-hash' } }),
      item('document', { kind: 'document', metadata: { sha256: HASH_A } }),
    ])).toEqual([]);
  });

  it('keeps vault items excluded and includes hidden photos only after explicit opt-in', () => {
    const matches = [
      item('visible', { metadata: { sha256: HASH_A } }),
      item('visible-copy', { metadata: { sha256: HASH_A } }),
      item('hidden', {
        flags: { pinned: false, hidden: true, vault: false },
        metadata: { sha256: HASH_A },
      }),
      item('vault', {
        flags: { pinned: false, hidden: false, vault: true },
        metadata: { sha256: HASH_A },
      }),
    ];

    expect(groupDuplicates(matches)[0]?.items.map(({ id }) => id)).toEqual(['visible', 'visible-copy']);
    expect(groupDuplicates(matches)[0]?.items.map(({ id }) => id)).not.toContain('vault');
    expect(groupDuplicates(matches, true)[0]?.items.map(({ id }) => id)).toEqual(['visible', 'visible-copy', 'hidden']);
  });

  it('ignores a single item even if it has a valid content hash', () => {
    expect(groupDuplicates([item('one', { metadata: { sha256: HASH_A } })])).toEqual([]);
  });
});
