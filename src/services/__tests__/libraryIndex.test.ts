import { describe, expect, it } from 'vitest';
import type { OgItem } from '../../types/OgItem';
import { LibraryIndex } from '../libraryIndex';

function item(id: string, overrides: Partial<OgItem> = {}): OgItem {
  return {
    id,
    kind: 'document',
    title: id,
    mime: 'application/pdf',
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

describe('LibraryIndex', () => {
  it('finds items by term across title and tags', () => {
    const index = new LibraryIndex();
    index.addAll([item('Contract', { tags: ['legal'] }), item('Holiday photo', { kind: 'image' })]);
    expect(index.search('contract').hits.map((h) => h.item.id)).toEqual(['Contract']);
    expect(index.search('legal').total).toBe(1);
  });

  it('filters by facets: kind, pinned, duplicate, size', () => {
    const index = new LibraryIndex();
    index.addAll([
      item('a', { kind: 'image' }),
      item('b', { kind: 'image', flags: { pinned: true, hidden: false, vault: false } }),
      item('c', { size: 900, flags: { pinned: false, hidden: false, vault: false, duplicateOf: 'a' } }),
    ]);
    expect(index.search('kind:image pinned:true').total).toBe(1);
    expect(index.search('duplicate:true').hits[0].item.id).toBe('c');
    expect(index.search('size:>500').total).toBe(1);
  });

  it('excludes negated terms and honours OR', () => {
    const index = new LibraryIndex();
    index.addAll([item('Chopin live'), item('Chopin studio'), item('Miles Davis')]);
    expect(index.search('chopin -live').total).toBe(1);
    expect(index.search('chopin OR miles').total).toBe(3);
  });

  it('groups results by kind with counts', () => {
    const index = new LibraryIndex();
    index.addAll([
      item('alpha', { kind: 'audio' }),
      item('bravo', { kind: 'audio' }),
      item('charlie', { kind: 'video' }),
    ]);
    const results = index.search('alpha OR bravo OR charlie');
    expect(results.groups.audio.count).toBe(2);
    expect(results.groups.video.count).toBe(1);
  });

  it('ranks recents above untouched items', () => {
    const index = new LibraryIndex();
    index.addAll([item('old hit'), item('new hit')]);
    index.touch('old hit');
    index.touch('new hit');
    index.touch('new hit');
    expect(index.recents().map((i) => i.id)).toEqual(['new hit', 'old hit']);
  });
});
