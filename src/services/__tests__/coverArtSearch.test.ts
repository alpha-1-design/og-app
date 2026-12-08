import { describe, expect, it } from 'vitest';
import type { OgItem } from '../../types/OgItem';
import { coverArtQuery, coverArtSearchUrl } from '../coverArtSearch';

function item(overrides: Partial<OgItem> = {}): OgItem {
  return {
    id: 'id',
    kind: 'audio',
    title: 'Blue in Green',
    mime: 'audio/flac',
    size: 1,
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

describe('cover art search', () => {
  it('searches by album and artist, not the track title', () => {
    const track = item({ metadata: { album: 'Kind of Blue', artist: 'Miles Davis' } });
    expect(coverArtQuery(track)).toBe('Kind of Blue Miles Davis');
  });

  it('falls back to the title when there is no album', () => {
    expect(coverArtQuery(item())).toBe('Blue in Green');
  });

  it('searches films by title', () => {
    const film = item({ kind: 'video', title: 'Blade Runner', metadata: { album: 'ignored', artist: 'ignored' } });
    expect(coverArtQuery(film)).toBe('Blade Runner');
  });

  it('builds an encoded image search URL', () => {
    const track = item({ metadata: { album: 'Kind of Blue & More', artist: 'Miles Davis' } });
    const url = coverArtSearchUrl(track);
    expect(url.startsWith('https://www.google.com/search?tbm=isch&q=')).toBe(true);
    expect(url).toContain(encodeURIComponent('Kind of Blue & More Miles Davis cover art'));
    expect(url).not.toContain(' ');
  });

  it('still searches when an item has no usable name', () => {
    const blank = item({ title: '   ', metadata: {} });
    expect(coverArtSearchUrl(blank)).toContain(encodeURIComponent('album cover art'));
  });
});
