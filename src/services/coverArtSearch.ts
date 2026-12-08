import type { OgItem } from '../types/OgItem';
import { getPlatform } from '../platform/runtime';
import { deviceScanner } from '../platform/capacitor/deviceScanner';
import { metadataText } from '../modules/media/metadata';

/**
 * A missing cover is usually findable by the album, not the track, so the
 * search leans on album/artist and falls back to the title. Videos search by
 * title alone, which is what film posters are indexed under.
 */
export function coverArtQuery(item: OgItem): string {
  if (item.kind === 'video') return item.title.trim();
  const artist = metadataText(item, 'artist', 'artists', 'albumArtist') ?? '';
  const album = metadataText(item, 'album', 'albumTitle') ?? '';
  const subject = album.trim() || item.title.trim();
  return [subject, artist.trim()].filter(Boolean).join(' ');
}

/**
 * Images search, not a general web search: the user is looking at covers.
 * The query goes to Google in the user's own browser — OG itself never opens
 * a socket, so the library stays offline and nothing about the file is sent
 * by the app.
 */
export function coverArtSearchUrl(item: OgItem): string {
  const query = coverArtQuery(item);
  const term = query ? `${query} cover art` : 'album cover art';
  return `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(term)}`;
}

/** Opens the search in the system browser (Android) or a new tab (web). */
export async function openCoverArtSearch(item: OgItem): Promise<void> {
  const url = coverArtSearchUrl(item);
  if (getPlatform().kind === 'capacitor') {
    await deviceScanner.openExternal(url);
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}
