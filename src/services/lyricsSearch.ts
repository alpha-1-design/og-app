import { fetchRemoteText } from './remoteLookup';

export interface LyricsSearchResult {
  id: number;
  title: string;
  artist: string;
  album: string;
  durationMs: number;
  /** LRC text when the service has it; null for plain-only entries. */
  synced: string | null;
  plain: string | null;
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

export function lyricsSearchEndpoint(query: string): string {
  return `${LRCLIB_SEARCH}?q=${encodeURIComponent(query.trim())}`;
}

/** The text that should be stored for a hit: timed first, plain second. */
export function lyricsResultText(result: LyricsSearchResult): string | null {
  return result.synced?.trim() || result.plain?.trim() || null;
}

/**
 * Parses LRCLIB's search payload. Entries without lyrics (instrumentals,
 * deleted records) are dropped so the list never offers a dead choice.
 */
export function parseLyricsResults(payload: unknown): LyricsSearchResult[] {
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
    });
  }
  return results;
}

export async function searchLyricsOnline(query: string): Promise<LyricsSearchResult[]> {
  const term = query.trim();
  if (!term) return [];
  const text = await fetchRemoteText(lyricsSearchEndpoint(term));
  let payload: unknown;
  try {
    payload = JSON.parse(text) as unknown;
  } catch {
    throw new Error('The lyrics service returned something unreadable.');
  }
  return parseLyricsResults(payload);
}

/** A useful first query: the title plus the artist, without the file noise. */
export function lyricsSearchQuery(title: string, artist: string): string {
  return [title, artist].filter((part) => part && part.trim()).join(' ').trim();
}
