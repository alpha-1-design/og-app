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
 * Groups tracks by artist (case-insensitively so "Miles" and "miles" share one
 * banner), most prolific first, so the circular artist banners and the Artists
 * view show the same people in the same order.
 */
export function buildArtists(tracks: OgItem[]): MusicArtist[] {
  const map = new Map<string, { names: Map<string, number>; tracks: OgItem[] }>();
  for (const track of tracks) {
    const name = artistName(track).trim() || 'Unknown artist';
    const key = name.toLocaleLowerCase();
    const existing = map.get(key);
    if (existing) {
      existing.names.set(name, (existing.names.get(name) ?? 0) + 1);
      existing.tracks.push(track);
    } else {
      map.set(key, { names: new Map([[name, 1]]), tracks: [track] });
    }
  }
  return [...map.values()]
    .map(({ names, tracks: artistTracks }) => {
      const displayName = [...names.entries()]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
      return {
        name: displayName,
        tracks: artistTracks,
        albums: [...new Set(
          artistTracks
            .map((track) => metadataText(track, 'album', 'albumTitle'))
            .filter((album): album is string => Boolean(album)),
        )],
        artworkItem: artistTracks.find((track) => Boolean(mediaArtwork(track))) ?? artistTracks[0],
      };
    })
    .sort((a, b) => b.tracks.length - a.tracks.length || a.name.localeCompare(b.name));
}
