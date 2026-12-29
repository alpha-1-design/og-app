import { describe, expect, it } from 'vitest';
import type { OgItem } from '../../types/OgItem';
import { artistName, buildArtists } from '../musicArtists';

function track(id: string, title: string, metadata: Record<string, string> = {}): OgItem {
  return {
    id,
    kind: 'audio',
    title,
    mime: 'audio/flac',
    size: 1024,
    blobKey: null,
    sourceDevice: 'phone',
    createdAt: 1,
    modifiedAt: 1,
    tags: [],
    collections: [],
    flags: { pinned: false, hidden: false, vault: false },
    metadata,
  };
}

describe('buildArtists', () => {
  it('groups tracks by artist, most prolific first, and lists unique albums', () => {
    const artists = buildArtists([
      track('1', 'Blue in Green', { artist: 'Miles Davis', album: 'Kind of Blue' }),
      track('2', 'Come Together', { artist: 'The Beatles', album: 'Abbey Road' }),
      track('3', 'So What', { artist: 'Miles Davis', album: 'Kind of Blue' }),
      track('4', 'Freddie Freeloader', { artist: 'Miles Davis', album: 'Kind of Blue' }),
    ]);
    expect(artists.map((artist) => artist.name)).toEqual(['Miles Davis', 'The Beatles']);
    expect(artists[0].tracks.map((item) => item.id)).toEqual(['1', '3', '4']);
    expect(artists[0].albums).toEqual(['Kind of Blue']);
    expect(artists[1].albums).toEqual(['Abbey Road']);
  });

  it('uses a track with real artwork as the portrait when one exists', () => {
    const artists = buildArtists([
      track('1', 'Plain', { artist: 'A' }),
      track('2', 'Covered', { artist: 'A', artwork: 'data:image/jpeg;base64,abc' }),
    ]);
    expect(artists[0].artworkItem.id).toBe('2');
  });

  it('puts tracks without an artist name under Unknown artist', () => {
    const artists = buildArtists([
      track('1', 'One', {}),
      track('2', 'Two', { artists: '  ' }),
    ]);
    expect(artists).toHaveLength(1);
    expect(artists[0].name).toBe('Unknown artist');
    expect(artists[0].tracks).toHaveLength(2);
  });

  it('merges artist names regardless of casing using the most common casing', () => {
    const artists = buildArtists([
      track('1', 'One', { artist: 'Miles Davis' }),
      track('2', 'Two', { artist: 'miles davis' }),
      track('3', 'Three', { artist: 'Miles Davis' }),
    ]);
    expect(artists).toHaveLength(1);
    expect(artists[0].name).toBe('Miles Davis');
    expect(artists[0].tracks).toHaveLength(3);
  });

  it('reads the artists list field when artist is missing', () => {
    expect(artistName(track('1', 'One', { artists: 'Various People' }))).toBe('Various People');
  });
});
