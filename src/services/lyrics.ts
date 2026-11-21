export interface LyricLine {
  atMs: number;
  text: string;
}

const TIMESTAMP = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
const OFFSET_TAG = /(?:^|\n)\s*\[offset:\s*([+-]?\d+)\s*\]/i;
const WORD_TAG = /<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g;

function timestampToMs(minutes: string, seconds: string, fraction: string | undefined): number {
  const fractionDigits = (fraction ?? '').padEnd(3, '0');
  const centiseconds = Number(fractionDigits.slice(0, 3));
  return (Number(minutes) * 60 + Number(seconds)) * 1000 + (Number.isFinite(centiseconds) ? centiseconds : 0);
}

/**
 * Parses LRC into timed lines. Supports the real-world variants: several
 * timestamps on one line (a repeated chorus), `[mm:ss:xx]` as well as
 * `[mm:ss.xx]`, enhanced-LRC `<mm:ss.xx>` word tags (stripped), `[offset:±ms]`
 * and timestamped lines with no text, which players use to clear the display
 * during an instrumental break.
 */
export function parseLyrics(source: string): LyricLine[] {
  const offsetMatch = OFFSET_TAG.exec(source);
  // "+500" makes lyrics appear 500 ms sooner, so the cue moves earlier.
  const offset = offsetMatch ? Number(offsetMatch[1]) : 0;
  const seen = new Set<string>();
  const lines: LyricLine[] = [];

  const push = (stamp: RegExpMatchArray, text: string) => {
    const atMs = Math.max(0, timestampToMs(stamp[1], stamp[2], stamp[3]) - offset);
    const clean = text.replace(WORD_TAG, '').trim();
    const key = `${atMs}\u0000${clean}`;
    if (seen.has(key)) return;
    seen.add(key);
    lines.push({ atMs, text: clean });
  };

  for (const raw of source.split(/\r?\n/)) {
    const stamps = [...raw.matchAll(TIMESTAMP)];
    if (stamps.length === 0) continue;

    // Repeated timestamps at the start of the line share one lyric text;
    // timestamps spread through the line each own the words after them.
    let cursor = 0;
    let leading = 0;
    for (const stamp of stamps) {
      if ((stamp.index ?? -1) !== cursor) break;
      leading += 1;
      cursor += stamp[0].length;
    }

    if (leading > 1) {
      const text = raw.slice(cursor);
      for (let index = 0; index < leading; index += 1) push(stamps[index], text);
    } else {
      stamps.forEach((stamp, index) => {
        const from = (stamp.index ?? 0) + stamp[0].length;
        const to = index + 1 < stamps.length ? (stamps[index + 1].index ?? raw.length) : raw.length;
        push(stamp, raw.slice(from, to));
      });
    }
  }

  return lines.sort((a, b) => a.atMs - b.atMs);
}

const LRC_HEURISTIC = /(^|\n)\s*\[\d{1,2}:\d{1,2}(?:[.:]\d{1,3})?\]/;

/** True when the text carries LRC timestamps. */
export function looksLikeLrc(source: string): boolean {
  return LRC_HEURISTIC.test(source);
}

/** Plain lyrics, in order, with no invented timings. */
export function plainLyricLines(source: string): LyricLine[] {
  return source
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((text, index) => ({ atMs: index, text }));
}

/**
 * Old builds spread plain lyrics evenly across the track and then pretended
 * that timing was real — which is why the panel ran ahead through instrumental
 * intros and pauses. Kept only for callers that explicitly want an estimate.
 */
export function pseudoTimedLines(source: string, durationMs: number): LyricLine[] {
  const texts = source.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (texts.length === 0) return [];
  const span = Math.max(30_000, durationMs > 0 ? durationMs : 240_000) * 0.92;
  return texts.map((text, index) => ({ atMs: Math.round((index / texts.length) * span), text }));
}

/** Writes user-synced lines back out as LRC so they survive a restart. */
export function toLrc(lines: LyricLine[]): string {
  return [...lines]
    .filter((line) => Number.isFinite(line.atMs) && line.atMs >= 0)
    .sort((a, b) => a.atMs - b.atMs)
    .map((line) => {
      const minutes = Math.floor(line.atMs / 60_000);
      const seconds = Math.floor(line.atMs / 1000) % 60;
      const centis = Math.floor(line.atMs % 1000 / 10);
      return `[${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(centis).padStart(2, '0')}]${line.text}`;
    })
    .join('\n');
}

/** Text with control characters removed and Windows line endings normalised. */
export function sanitizeLyricsText(source: string): string {
  const normalized = source.replace(/\r\n?/g, '\n');
  let output = '';
  for (const char of normalized) {
    const code = char.codePointAt(0) ?? 0;
    if (code === 0 || code === 0x7f) continue;
    if (code < 32 && char !== '\n' && char !== '\t') continue;
    output += char;
  }
  return output.trim();
}

/**
 * True when a lyric payload is really binary (or a broken decode of it). This
 * is what a .lrc read as UTF-8 when it was UTF-16 looks like: NULs, control
 * characters and replacement symbols instead of words.
 */
export function looksLikeBinaryText(source: string): boolean {
  if (!source) return false;
  const sample = source.slice(0, 8192);
  let bad = 0;
  for (const char of sample) {
    const code = char.codePointAt(0) ?? 0;
    if (code === 0) bad += 4;
    else if (code === 0xfffd) bad += 1;
    else if (code < 32 && char !== '\n' && char !== '\r' && char !== '\t') bad += 1;
  }
  return bad > sample.length * 0.02;
}

/**
 * Decodes a lyric file or tag payload properly. UTF-16 .lrc files (common for
 * CJK lyrics) and BOM-marked UTF-8 used to be handed to a UTF-8 decoder, which
 * is exactly how the panel ended up showing binary soup.
 */
export function decodeLyricsBytes(bytes: Uint8Array): string {
  if (bytes.length === 0) return '';
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes.subarray(2));
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return new TextDecoder('utf-8').decode(bytes.subarray(3));

  const probe = bytes.subarray(0, Math.min(bytes.length, 4096));
  let zeros = 0;
  for (const byte of probe) if (byte === 0) zeros += 1;
  // BOM-less UTF-16: ASCII lyrics have a NUL every other byte.
  if (zeros > probe.length * 0.2) {
    const evenZeros = probe.filter((byte, index) => index % 2 === 0 && byte === 0).length;
    const oddZeros = probe.filter((byte, index) => index % 2 === 1 && byte === 0).length;
    return new TextDecoder(evenZeros > oddZeros ? 'utf-16be' : 'utf-16le').decode(bytes);
  }

  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    try {
      return new TextDecoder('gbk').decode(bytes);
    } catch {
      return new TextDecoder('windows-1252').decode(bytes);
    }
  }
}

/** A lyric source once it is safe to store and display, or null if it is junk. */
export function usableLyricsText(source: string | null | undefined): string | null {
  if (!source) return null;
  // Check before stripping: NULs are the strongest binary signal there is.
  if (looksLikeBinaryText(source)) return null;
  const clean = sanitizeLyricsText(source);
  if (!clean || looksLikeBinaryText(clean)) return null;
  return clean;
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
 * timing, plain text stays plain (no invented timestamps). Returns null when
 * there is nothing usable.
 */
export function normalizePastedLyrics(text: string): LyricLine[] | null {
  const clean = usableLyricsText(text);
  if (!clean) return null;
  const lines = looksLikeLrc(clean) ? parseLyrics(clean) : plainLyricLines(clean);
  return lines.length > 0 ? lines : null;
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
 * Every source is sanitised first, so a mis-decoded or binary payload is
 * rejected instead of being shown as gibberish. Returns null when nothing
 * usable came back.
 */
export async function resolveLyrics(input: ResolveLyricsInput): Promise<ResolvedLyrics | null> {
  const stored = usableLyricsText(input.stored);
  if (stored) return { text: stored, source: 'stored' };
  const embedded = usableLyricsText(await input.readEmbedded?.().catch(() => null));
  if (embedded) return { text: embedded, source: 'embedded' };
  const sidecar = usableLyricsText(await input.readSidecar?.().catch(() => null));
  if (sidecar) return { text: sidecar, source: 'sidecar' };
  const online = usableLyricsText(await fetchLrclib(input.title, input.artist, input.durationMs));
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
