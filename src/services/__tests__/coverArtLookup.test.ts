import { describe, expect, it } from 'vitest';
import type { OgItem } from '../../types/OgItem';
import {
  coverArtSearchEndpoint,
  coverArtSearchQuery,
  hasCustomArtwork,
  parseCoverArtResults,
  parseDeezerResults,
  withCustomArtwork,
  withoutCustomArtwork,
} from '../coverArtLookup';

function item(overrides: Partial<OgItem> = {}): OgItem {
  return {
    id: 'track-1',
    kind: 'audio',
    title: 'Midnight City',
    mime: 'audio/mpeg',
    size: 1000,
    blobKey: null,
    sourceDevice: 'android',
    createdAt: 1,
    modifiedAt: 1,
    tags: [],
    collections: [],
    flags: { pinned: false, hidden: false, vault: false },
    metadata: { artist: 'M83', album: 'Hurry Up, We’re Dreaming' },
    ...overrides,
  };
}

describe('cover art search', () => {
  it('searches by album and artist for songs, and by title for films', () => {
    expect(coverArtSearchQuery(item())).toBe('Hurry Up, We’re Dreaming M83');
    expect(coverArtSearchQuery(item({ kind: 'video', title: 'Arrival', metadata: {} }))).toBe('Arrival');
  });

  it('builds an album search for music and a movie search for films', () => {
    const music = new URL(coverArtSearchEndpoint('Daft Punk', 'music'));
    expect(music.searchParams.get('entity')).toBe('album');
    expect(music.searchParams.get('media')).toBe('music');
    const movie = new URL(coverArtSearchEndpoint('Dune', 'movie'));
    expect(movie.searchParams.get('entity')).toBe('movie');
  });

  it('upgrades previews and drops entries without artwork or duplicates', () => {
    const results = parseCoverArtResults(
      {
        results: [
          {
            collectionId: 1,
            collectionName: 'Discovery',
            artistName: 'Daft Punk',
            artworkUrl100: 'https://is1.mzstatic.com/a/100x100bb.jpg',
          },
          {
            collectionId: 2,
            collectionName: 'Discovery (Deluxe)',
            artistName: 'Daft Punk',
            artworkUrl100: 'https://is1.mzstatic.com/a/100x100bb.jpg',
          },
          { collectionName: 'No cover' },
        ],
      },
      'music',
    );
    expect(results).toHaveLength(1);
    expect(results[0].artworkUrl).toBe('https://is1.mzstatic.com/a/600x600bb.jpg');
    expect(results[0].title).toBe('Discovery');
    expect(results[0].subtitle).toBe('Daft Punk');
  });

  it('reads film entries with genre and year', () => {
    const [result] = parseCoverArtResults(
      { results: [{ trackId: 9, trackName: 'Dune', primaryGenreName: 'Sci-Fi', releaseDate: '2021-09-15T07:00:00Z', artworkUrl100: 'https://x/100x100bb.png' }] },
      'movie',
    );
    expect(result.title).toBe('Dune');
    expect(result.subtitle).toBe('Sci-Fi · 2021');
  });

  it('reads Deezer album rows as a second cover catalog', () => {
    const results = parseDeezerResults({
      data: [
        { id: 42, title: 'Discovery', artist: { name: 'Daft Punk' }, cover_xl: 'https://cdn.deezer.com/a/1000x1000.jpg', cover_big: 'https://cdn.deezer.com/a/500x500.jpg' },
        { id: 43, title: 'No art', artist: { name: 'Nobody' } },
      ],
    });
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ title: 'Discovery', subtitle: 'Daft Punk', source: 'Deezer' });
    expect(results[0].thumbnailUrl).toContain('500x500');
  });

  it('marks a chosen cover and can clear it again', () => {
    const withCover = withCustomArtwork(item(), 'data:image/jpeg;base64,abc');
    expect(hasCustomArtwork(withCover)).toBe(true);
    const cleared = withoutCustomArtwork(withCover);
    expect(hasCustomArtwork(cleared)).toBe(false);
    expect(cleared.metadata.artwork).toBeUndefined();
  });

  it('leaves embedded artwork alone unless it was a custom choice', () => {
    const embedded = item({ metadata: { artwork: 'data:image/jpeg;base64,native' } });
    expect(withoutCustomArtwork(embedded).metadata.artwork).toBe('data:image/jpeg;base64,native');
  });
});
