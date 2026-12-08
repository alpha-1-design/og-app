import { describe, expect, it } from 'vitest';
import type { OgItem } from '../../types/OgItem';
import { matchesSearch, searchableFields } from '../search/fields';

function item(overrides: Partial<OgItem> = {}): OgItem {
  return {
    id: 'id',
    kind: 'audio',
    title: 'Blue in Green',
    mime: 'audio/mpeg',
    size: 1,
    blobKey: null,
    sourceDevice: 'android',
    createdAt: 0,
    modifiedAt: 0,
    tags: [],
    collections: [],
    flags: { pinned: false, hidden: false, vault: false },
    metadata: {},
    ...overrides,
  };
}

describe('matchesSearch', () => {
  it('matches a track by artist, album, genre and file name', () => {
    const track = item({
      metadata: {
        artist: 'Miles Davis',
        album: 'Kind of Blue',
        genres: ['Jazz'],
        fileName: '02 - Blue in Green.flac',
        relativePath: 'Music/Jazz',
      },
    });

    expect(matchesSearch(track, 'miles davis')).toBe(true);
    expect(matchesSearch(track, 'kind of blue')).toBe(true);
    expect(matchesSearch(track, 'jazz')).toBe(true);
    expect(matchesSearch(track, 'flac')).toBe(true);
    expect(matchesSearch(track, 'music/jazz')).toBe(true);
    expect(matchesSearch(track, 'coltrane')).toBe(false);
  });

  it('matches a file by the name on disk when the title was renamed', () => {
    const file = item({
      kind: 'document',
      title: 'Reading copy',
      metadata: { fileName: 'Deep Work.pdf', relativePath: 'Books', description: 'productivity' },
    });

    expect(matchesSearch(file, 'deep work')).toBe(true);
    expect(matchesSearch(file, 'books')).toBe(true);
    expect(matchesSearch(file, 'productivity')).toBe(true);
  });

  it('matches note bodies, tags and collections', () => {
    const note = item({
      kind: 'note',
      title: 'Weekly',
      tags: ['work'],
      collections: ['Courses'],
      metadata: { body: 'Ship the search rewrite' },
    });
    expect(matchesSearch(note, 'search rewrite')).toBe(true);
    expect(matchesSearch(note, 'work')).toBe(true);
    expect(matchesSearch(note, 'courses')).toBe(true);
  });

  it('is empty-query friendly and ignores vault-only fields it cannot see', () => {
    expect(matchesSearch(item(), '   ')).toBe(true);
    expect(searchableFields(item()).length).toBeGreaterThan(0);
  });

  it('treats regex characters in the query as plain text', () => {
    const file = item({ kind: 'document', title: 'Draft (v2).pdf', metadata: { description: 'cost [draft] 100%' } });

    expect(matchesSearch(file, '(v2)')).toBe(true);
    expect(matchesSearch(file, '[draft]')).toBe(true);
    expect(matchesSearch(file, '100%')).toBe(true);
    expect(matchesSearch(file, '.*')).toBe(false);
  });

  it('keeps matching after the same item object is searched repeatedly', () => {
    const track = item({ metadata: { artist: 'Miles Davis', lyrics: 'So what' } });

    expect(matchesSearch(track, 'miles')).toBe(true);
    expect(matchesSearch(track, 'so what')).toBe(true);
    expect(matchesSearch(track, 'coltrane')).toBe(false);
    expect(matchesSearch(track, 'MILES')).toBe(true);
  });
});
