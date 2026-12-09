import { fetchRemoteText } from './remoteLookup';

export type LyricsProvider = 'LRCLIB' | 'lyrics.ovh';

export interface LyricsSearchResult {
  id: number;
  title: string;
  artist: string;
  album: string;
  durationMs: number;
  /** LRC text when the service has it; null for plain-only entries. */
  synced: string | null;
  plain: string | null;
  provider: LyricsProvider;
}

interface LrclibEntry {
  id?: number;
  trackName?: string;
  artistName?: string;
  albumName?: string;
  duration?: number;
  instrumental?: boolean;
  syncedLyrics?: string | null;
  plainLyrics?: string | null;
}

const LRCLIB_SEARCH = 'https://lrclib.net/api/search';
const OVH_API = 'https://api.lyrics.ovh/v1';

export function lyricsSearchEndpoint(query: string): string {
  return `${LRCLIB_SEARCH}?q=${encodeURIComponent(query.trim())}`;
}

/** The plain-lyrics endpoint on lyrics.ovh; artist and title are path segments. */
export function lyricsOvhEndpoint(title: string, artist: string): string {
  const path = [artist, title].map((part) => encodeURIComponent(part.trim())).join('/');
  return `${OVH_API}/${path}`;
}

/** The text that should be stored for a hit: timed first, plain second. */
export function lyricsResultText(result: LyricsSearchResult): string | null {
  return result.synced?.trim() || result.plain?.trim() || null;
}

/**
 * Parses LRCLIB's search payload. Entries without lyrics (instrumentals,
 * deleted records) are dropped so the list never offers a dead choice.
 */
export function parseLyricsResults(payload: unknown, provider: LyricsProvider = 'LRCLIB'): LyricsSearchResult[] {
  if (!Array.isArray(payload)) return [];
  const results: LyricsSearchResult[] = [];
  for (const raw of payload) {
    if (!raw || typeof raw !== 'object') continue;
    const entry = raw as LrclibEntry;
    const synced = typeof entry.syncedLyrics === 'string' && entry.syncedLyrics.trim() ? entry.syncedLyrics : null;
    const plain = typeof entry.plainLyrics === 'string' && entry.plainLyrics.trim() ? entry.plainLyrics : null;
    if (!synced && !plain) continue;
    results.push({
      id: Number(entry.id ?? results.length),
      title: entry.trackName?.trim() || 'Untitled',
      artist: entry.artistName?.trim() || '',
      album: entry.albumName?.trim() || '',
      durationMs: Number.isFinite(entry.duration) ? Math.max(0, Number(entry.duration) * 1000) : 0,
      synced,
      plain,
      provider,
    });
  }
  return results;
}

/** lyrics.ovh answers `{ lyrics: "..." }` or an error object. */
export function parseOvhLyrics(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null;
  const value = (payload as { lyrics?: unknown }).lyrics;
  if (typeof value !== 'string') return null;
  const text = value.replace(/\r\n/g, '\n').trim();
  if (text.length < 20) return null;
  // The service answers with a friendly sentence when it has no sheet.
  if (/^(sorry|we don'?t have|no lyrics|instrumental)/i.test(text)) return null;
  return text;
}

async function searchLrclib(term: string): Promise<LyricsSearchResult[]> {
  const text = await fetchRemoteText(lyricsSearchEndpoint(term));
  const payload = JSON.parse(text) as unknown;
  return parseLyricsResults(payload, 'LRCLIB');
}

async function searchOvh(term: string): Promise<LyricsSearchResult[]> {
  const full = term.trim();
  if (!full) return [];
  // lyrics.ovh needs both halves in the path. Without a separator there is
  // nothing sensible to ask it, so skip instead of inventing an artist.
  const split = full.match(/^(.+?)\s+[-–—]\s+(.+)$|^(.+?)\s+by\s+(.+)$/i);
  if (!split) return [];
  const artist = (split[2] ?? split[4] ?? '').trim();
  const title = (split[1] ?? split[3] ?? '').trim();
  return searchOvhByTitle(title, artist);
}

/** Looks a plain sheet up by its own title and artist on lyrics.ovh. */
export async function searchOvhByTitle(title: string, artist: string): Promise<LyricsSearchResult[]> {
  if (!title.trim() || !artist.trim()) return [];
  const text = await fetchRemoteText(lyricsOvhEndpoint(title, artist));
  const payload = JSON.parse(text) as unknown;
  const lyrics = parseOvhLyrics(payload);
  if (!lyrics) return [];
  return [{
    id: -Math.abs(hashText(`${title}|${artist}`)) || -1,
    title,
    artist,
    album: '',
    durationMs: 0,
    synced: null,
    plain: lyrics,
    provider: 'lyrics.ovh',
  }];
}

function hashText(value: string): number {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) | 0;
  }
  return hash;
}

/** Plain lyrics from lyrics.ovh, for the automatic catalog fallback. */
export async function fetchOvhLyrics(title: string, artist: string): Promise<string | null> {
  const results = await searchOvhByTitle(title, artist).catch(() => []);
  return results[0]?.plain ?? null;
}

function dedupe(results: LyricsSearchResult[]): LyricsSearchResult[] {
  const seen = new Set<string>();
  const merged: LyricsSearchResult[] = [];
  for (const result of results) {
    const text = lyricsResultText(result) ?? '';
    const key = `${result.title.toLowerCase()}|${result.artist.toLowerCase()}|${text.slice(0, 80)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(result);
  }
  return merged;
}

/**
 * Searches every lyrics catalog OG knows in parallel. A provider that is
 * offline or blocked never hides the others; timed LRCLIB hits stay on top.
 */
export async function searchLyricsOnline(query: string, artist = ''): Promise<LyricsSearchResult[]> {
  const term = query.trim();
  if (!term) return [];
  const ovhPromise = artist.trim()
    ? searchOvhByTitle(term, artist).catch(() => [])
    : searchOvh(term).catch(() => []);
  const [lrclib, ovh] = await Promise.all([
    searchLrclib(term).catch((error: unknown) => error),
    ovhPromise,
  ]);
  const lrclibResults = Array.isArray(lrclib) ? lrclib : [];
  if (!Array.isArray(lrclib) && ovh.length === 0) {
    throw lrclib instanceof Error ? lrclib : new Error('The lyrics services did not answer.');
  }
  return dedupe([...lrclibResults, ...ovh]).sort((a, b) => Number(Boolean(b.synced)) - Number(Boolean(a.synced)));
}

/** A useful first query: the title plus the artist, without the file noise. */
export function lyricsSearchQuery(title: string, artist: string): string {
  return [title, artist].filter((part) => part && part.trim()).join(' ').trim();
}
