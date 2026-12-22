import type { OgItem } from '../types/OgItem';
import { mediaArtwork, metadataText } from '../modules/media/metadata';

export interface MusicArtist {
  name: string;
  tracks: OgItem[];
  albums: string[];
  /** The track whose artwork best represents the artist: a real cover when one exists. */
  artworkItem: OgItem;
}

/** The artist a track belongs to, kept consistent with the Artists view grouping. */
export function artistName(item: OgItem): string {
  return metadataText(item, 'artist', 'artists') ?? 'Unknown artist';
}

/**
 * Groups tracks by artist, most prolific first, so the circular artist banners
 * and the Artists view show the same people in the same order.
 */
export function buildArtists(tracks: OgItem[]): MusicArtist[] {
  const map = new Map<string, OgItem[]>();
  for (const track of tracks) {
    const name = artistName(track);
    const existing = map.get(name);
    if (existing) existing.push(track);
    else map.set(name, [track]);
  }
  return [...map.entries()]
    .map(([name, artistTracks]) => ({
      name,
      tracks: artistTracks,
      albums: [...new Set(
        artistTracks
          .map((track) => metadataText(track, 'album', 'albumTitle'))
          .filter((album): album is string => Boolean(album)),
      )],
      artworkItem: artistTracks.find((track) => Boolean(mediaArtwork(track))) ?? artistTracks[0],
    }))
    .sort((a, b) => b.tracks.length - a.tracks.length || a.name.localeCompare(b.name));
}
