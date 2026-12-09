import type { OgItem } from '../types/OgItem';
import { metadataText } from '../modules/media/metadata';
import { coverArtQuery } from './coverArtSearch';
import { fetchRemoteImageDataUrl, fetchRemoteText } from './remoteLookup';

export interface CoverArtResult {
  id: string;
  title: string;
  subtitle: string;
  /** Full-size artwork, already upgraded from the 100px preview. */
  artworkUrl: string;
  /** Small preview for the results grid. */
  thumbnailUrl: string;
  /** Which catalog the cover came from, shown under the tile. */
  source?: string;
}

const ITUNES_ENDPOINT = 'https://itunes.apple.com/search';
const DEEZER_ALBUM_SEARCH = 'https://api.deezer.com/search/album';

export type CoverArtTarget = 'music' | 'movie';

function targetFor(item: OgItem): CoverArtTarget {
  return item.kind === 'video' ? 'movie' : 'music';
}

/** The words a cover search should start with: album + artist, or film title. */
export function coverArtSearchQuery(item: OgItem): string {
  return coverArtQuery(item) || item.title.trim();
}

export function coverArtSearchEndpoint(query: string, target: CoverArtTarget): string {
  const params = new URLSearchParams({
    term: query,
    media: target === 'movie' ? 'movie' : 'music',
    entity: target === 'movie' ? 'movie' : 'album',
    limit: '12',
  });
  return `${ITUNES_ENDPOINT}?${params.toString()}`;
}

interface ItunesEntry {
  collectionId?: number;
  trackId?: number;
  collectionName?: string;
  trackName?: string;
  artistName?: string;
  primaryGenreName?: string;
  releaseDate?: string;
  artworkUrl100?: string;
}

function upgradeArtwork(url: string): string {
  return url.replace(/\/\d+x\d+bb\.(jpg|png)$/i, '/600x600bb.$1');
}

function yearOf(date: unknown): string {
  return typeof date === 'string' ? date.slice(0, 4) : '';
}

/** Parses iTunes' JSON into the small shape the picker renders. */
export function parseCoverArtResults(payload: unknown, target: CoverArtTarget): CoverArtResult[] {
  const entries = payload && typeof payload === 'object' && Array.isArray((payload as { results?: unknown }).results)
    ? ((payload as { results: unknown[] }).results)
    : [];
  const seen = new Set<string>();
  const results: CoverArtResult[] = [];
  for (const raw of entries) {
    if (!raw || typeof raw !== 'object') continue;
    const entry = raw as ItunesEntry;
    const artwork = typeof entry.artworkUrl100 === 'string' ? entry.artworkUrl100 : '';
    if (!artwork) continue;
    const full = upgradeArtwork(artwork);
    if (seen.has(full)) continue;
    seen.add(full);
    const title = (target === 'movie' ? entry.trackName : entry.collectionName)?.trim() || entry.trackName?.trim() || 'Untitled';
    const subtitle = target === 'movie'
      ? [entry.primaryGenreName, yearOf(entry.releaseDate)].filter(Boolean).join(' · ')
      : entry.artistName?.trim() || '';
    results.push({
      id: String(entry.collectionId ?? entry.trackId ?? full),
      title,
      subtitle,
      artworkUrl: full,
      thumbnailUrl: artwork,
    });
  }
  return results;
}

/** Deezer's open album search: a second catalog with covers iTunes misses. */
export function deezerCoverSearchEndpoint(query: string): string {
  return `${DEEZER_ALBUM_SEARCH}?q=${encodeURIComponent(query.trim())}&limit=10`;
}

interface DeezerAlbum {
  id?: number;
  title?: string;
  cover_xl?: string;
  cover_big?: string;
  artist?: { name?: string };
}

/** Parses Deezer's album rows; entries without a cover are dropped. */
export function parseDeezerResults(payload: unknown): CoverArtResult[] {
  const entries = payload && typeof payload === 'object' && Array.isArray((payload as { data?: unknown }).data)
    ? ((payload as { data: unknown[] }).data)
    : [];
  const results: CoverArtResult[] = [];
  for (const raw of entries) {
    if (!raw || typeof raw !== 'object') continue;
    const entry = raw as DeezerAlbum;
    const artwork = entry.cover_xl || entry.cover_big;
    if (typeof artwork !== 'string' || !/^https:\/\//i.test(artwork)) continue;
    const title = entry.title?.trim() || 'Untitled';
    const subtitle = entry.artist?.name?.trim() || '';
    results.push({
      id: `deezer-${entry.id ?? artwork}`,
      title,
      subtitle,
      artworkUrl: artwork,
      thumbnailUrl: entry.cover_big || artwork,
      source: 'Deezer',
    });
  }
  return results;
}

async function searchItunes(term: string, target: CoverArtTarget): Promise<CoverArtResult[]> {
  const text = await fetchRemoteText(coverArtSearchEndpoint(term, target));
  let payload: unknown;
  try {
    payload = JSON.parse(text) as unknown;
  } catch {
    throw new Error('The artwork service returned something unreadable.');
  }
  return parseCoverArtResults(payload, target).map((result) => ({ ...result, source: 'iTunes' }));
}

async function searchDeezer(term: string): Promise<CoverArtResult[]> {
  const text = await fetchRemoteText(deezerCoverSearchEndpoint(term));
  const payload = JSON.parse(text) as unknown;
  return parseDeezerResults(payload);
}

/**
 * Live search across every cover catalog OG knows. Providers run in parallel
 * and a silent one never hides the others; the list alternates sources so the
 * first row is not all iTunes.
 */
export async function searchCoverArt(query: string, target: CoverArtTarget = 'music'): Promise<CoverArtResult[]> {
  const term = query.trim();
  if (!term) return [];
  const [itunes, deezer] = await Promise.all([
    searchItunes(term, target).catch((error: unknown) => error),
    target === 'music' ? searchDeezer(term).catch(() => []) : Promise.resolve([]),
  ]);
  const itunesResults = Array.isArray(itunes) ? itunes : [];
  if (!Array.isArray(itunes) && deezer.length === 0) {
    throw itunes instanceof Error ? itunes : new Error('The artwork services did not answer.');
  }
  const merged: CoverArtResult[] = [];
  const seen = new Set<string>();
  for (let index = 0; index < Math.max(itunesResults.length, deezer.length); index += 1) {
    for (const result of [itunesResults[index], deezer[index]]) {
      if (!result || seen.has(result.artworkUrl)) continue;
      seen.add(result.artworkUrl);
      merged.push(result);
    }
  }
  return merged;
}

export function coverArtTargetFor(item: OgItem): CoverArtTarget {
  return targetFor(item);
}

/**
 * Redraws a cover at a sane size before it is stored on the item. A 600px
 * JPEG keeps the library database small while still looking sharp behind the
 * player and in the notification.
 */
export async function coverArtToDataUrl(url: string, maxSize = 600): Promise<string> {
  const original = await fetchRemoteImageDataUrl(url);
  if (!original.startsWith('data:image/')) throw new Error('That artwork could not be downloaded.');
  if (typeof document === 'undefined') return original;
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('The artwork could not be decoded.'));
      element.src = original;
    });
    const scale = Math.min(1, maxSize / Math.max(image.naturalWidth, image.naturalHeight));
    if (scale >= 1 && original.length < 180_000) return original;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) return original;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.86);
  } catch {
    // A decode failure still leaves a usable downloaded image.
    return original;
  }
}

/** A song or film with artwork chosen by the user, ready to save. */
export function withCustomArtwork(item: OgItem, artwork: string): OgItem {
  return {
    ...item,
    metadata: { ...item.metadata, artwork, artworkSource: 'custom' },
  };
}

/** Back to the file's own embedded art / frame / generated cover. */
export function withoutCustomArtwork(item: OgItem): OgItem {
  const metadata = { ...item.metadata };
  if (metadata.artworkSource === 'custom') delete metadata.artwork;
  delete metadata.artworkSource;
  return { ...item, metadata };
}

export function hasCustomArtwork(item: OgItem): boolean {
  return item.metadata.artworkSource === 'custom' && typeof item.metadata.artwork === 'string';
}

/** A readable line for the details sheet: album/artist or film studio. */
export function coverArtSuggestion(item: OgItem): string {
  if (item.kind === 'video') return metadataText(item, 'year', 'releaseYear') ? `${item.title} ${metadataText(item, 'year', 'releaseYear')}` : item.title;
  const album = metadataText(item, 'album', 'albumTitle');
  const artist = metadataText(item, 'artist', 'artists', 'albumArtist');
  if (album && artist) return `${album} ${artist}`;
  return coverArtSearchQuery(item);
}
