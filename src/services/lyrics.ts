export interface LyricLine {
  atMs: number;
  text: string;
}

const TIMESTAMP = /\[(\d{1,2}):(\d{1,2})(?:[.:](\d{1,3}))?\]/;

function timestampToMs(minutes: string, seconds: string, fraction: string | undefined): number {
  const fractionDigits = (fraction ?? '').padEnd(3, '0');
  const centiseconds = Number(fractionDigits.slice(0, 3));
  return (Number(minutes) * 60 + Number(seconds)) * 1000 + (Number.isFinite(centiseconds) ? centiseconds : 0);
}

/** Parses LRC text into timed lines, sorted and de-duplicated. */
export function parseLyrics(source: string): LyricLine[] {
  const lines: LyricLine[] = [];
  for (const raw of source.split(/\r?\n/)) {
    const match = TIMESTAMP.exec(raw);
    if (!match) continue;
    const atMs = timestampToMs(match[1], match[2], match[3]);
    const text = raw.slice(match.index + match[0].length).trim();
    if (text) lines.push({ atMs, text });
  }
  return lines.sort((a, b) => a.atMs - b.atMs);
}

const LRC_HEURISTIC = /(^|\n)\s*\[\d{1,2}:\d{1,2}(?:[.:]\d{1,3})?\]/;

/** True when the text carries LRC timestamps. */
export function looksLikeLrc(source: string): boolean {
  return LRC_HEURISTIC.test(source);
}

/**
 * Unsynchronised lyrics get an even spread across the track so the panel can
 * still follow along; players like Lark do the same approximation.
 */
export function pseudoTimedLines(source: string, durationMs: number): LyricLine[] {
  const texts = source.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (texts.length === 0) return [];
  const span = Math.max(30_000, durationMs > 0 ? durationMs : 240_000) * 0.92;
  return texts.map((text, index) => ({ atMs: Math.round((index / texts.length) * span), text }));
}

export type LyricsSource = 'stored' | 'embedded' | 'sidecar' | 'online';

export interface ResolvedLyrics {
  text: string;
  source: LyricsSource;
}

interface LrcLibMatch {
  syncedLyrics?: string | null;
  plainLyrics?: string | null;
}

const LRCLIB_TIMEOUT_MS = 10_000;

async function fetchLrclib(track: string, artist: string, durationMs: number): Promise<string | null> {
  const query = new URLSearchParams({ track_name: track });
  if (artist.trim()) query.set('artist_name', artist.trim());
  if (durationMs > 0) query.set('duration', String(Math.round(durationMs / 1000)));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), LRCLIB_TIMEOUT_MS);
  try {
    const exact = await fetch(`https://lrclib.net/api/get?${query.toString()}`, { signal: controller.signal });
    if (exact.ok) {
      const match = (await exact.json()) as LrcLibMatch;
      const text = match.syncedLyrics?.trim() || match.plainLyrics?.trim();
      if (text) return text;
    }
    // The exact endpoint wants clean titles; search tolerates messy ones.
    const search = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(`${track} ${artist}`.trim())}`, {
      signal: controller.signal,
    });
    if (!search.ok) return null;
    const matches = (await search.json()) as LrcLibMatch[];
    const withSync = matches.find((match) => match.syncedLyrics?.trim());
    return withSync?.syncedLyrics?.trim() || matches.find((match) => match.plainLyrics?.trim())?.plainLyrics?.trim() || null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Turns lyrics pasted by the user into panel-ready lines: LRC keeps its
 * timing, plain text gets an even spread across the track. Returns null when
 * there is nothing usable.
 */
export function normalizePastedLyrics(text: string, durationMs: number): LyricLine[] | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  return looksLikeLrc(trimmed) ? parseLyrics(trimmed) : pseudoTimedLines(trimmed, durationMs);
}

export interface ResolveLyricsInput {
  uri: string;
  title: string;
  artist: string;
  durationMs: number;
  /** Item metadata previously persisted (embedded, sidecar or fetched). */
  stored: string | null;
  /** Native tag reader (Android only). */
  readEmbedded?: () => Promise<string | null>;
  /** <name>.lrc sitting next to the audio file, when the URI can express it. */
  readSidecar?: () => Promise<string | null>;
}

/**
 * Resolution order: what the library already has → the file's own tags → a
 * sidecar .lrc → LRCLIB (Lark-style online lookup; no key, CORS-enabled).
 * Returns null when every source came up empty.
 */
export async function resolveLyrics(input: ResolveLyricsInput): Promise<ResolvedLyrics | null> {
  if (input.stored && input.stored.trim()) return { text: input.stored.trim(), source: 'stored' };
  const embedded = await input.readEmbedded?.().catch(() => null);
  if (embedded && embedded.trim()) return { text: embedded.trim(), source: 'embedded' };
  const sidecar = await input.readSidecar?.().catch(() => null);
  if (sidecar && sidecar.trim()) return { text: sidecar.trim(), source: 'sidecar' };
  const online = await fetchLrclib(input.title, input.artist, input.durationMs);
  if (online) return { text: online, source: 'online' };
  return null;
}

/** The line active at the given playback position (last line whose start <= position). */
export function activeLyricLine(lines: LyricLine[], positionMs: number): number {
  let active = -1;
  for (let index = 0; index < lines.length; index += 1) {
    if (lines[index].atMs <= positionMs) active = index;
    else break;
  }
  return active;
}