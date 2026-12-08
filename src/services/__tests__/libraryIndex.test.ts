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

  it('finds notes by body text', () => {
    const index = new LibraryIndex();
    index.add(item('meeting notes', { kind: 'note', metadata: { body: 'Discuss the quarterly roadmap' } }));

    expect(index.search('quarterly roadmap').hits.map(({ item: hit }) => hit.id)).toEqual(['meeting notes']);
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

  it('hides hidden items from default search and requires an explicit hidden:true facet', () => {
    const index = new LibraryIndex();
    index.addAll([
      item('visible secretsearchterm'),
      item('hidden secretsearchterm', { flags: { pinned: false, hidden: true, vault: false } }),
    ]);

    expect(index.search('secretsearchterm').hits.map(({ item: hit }) => hit.id)).toEqual(['visible secretsearchterm']);
    expect(index.search('hidden:true secretsearchterm').hits.map(({ item: hit }) => hit.id)).toEqual([
      'hidden secretsearchterm',
    ]);
    expect(index.search('hidden:false secretsearchterm').hits.map(({ item: hit }) => hit.id)).toEqual([
      'visible secretsearchterm',
    ]);
  });

  it('never returns trashed notes through global search', () => {
    const index = new LibraryIndex();
    index.addAll([
      item('active secret', { kind: 'note' }),
      item('trashed secret', { kind: 'note', metadata: { deletedAt: 1 } }),
      item('hidden secret', { kind: 'note', flags: { pinned: false, hidden: true, vault: false } }),
    ]);

    expect(index.search('secret').hits.map(({ item: hit }) => hit.id)).toEqual(['active secret']);
    expect(index.search('hidden:true trashed secret').hits.map(({ item: hit }) => hit.id)).toEqual([]);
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

  it('syncs changes without reindexing untouched items', () => {
    const index = new LibraryIndex();
    const kept = item('kept note', { kind: 'note', metadata: { body: 'original body' } });
    const gone = item('gone note', { kind: 'note' });
    const added = item('added note', { kind: 'note' });
    index.sync([kept, gone]);
    expect(index.search('original').total).toBe(1);

    // Same object: nothing to redo.
    index.sync([kept]);
    expect(index.search('original').total).toBe(1);

    // A replaced object is re-indexed; removed ids drop out of every posting.
    const edited = { ...kept, metadata: { body: 'rewritten body' } };
    index.sync([edited, added]);
    expect(index.search('original').total).toBe(0);
    expect(index.search('rewritten').hits.map(({ item: hit }) => hit.id)).toEqual(['kept note']);
    expect(index.search('gone').total).toBe(0);
    expect(index.search('added').total).toBe(1);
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
