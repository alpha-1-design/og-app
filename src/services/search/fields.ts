import type { OgItem } from '../../types/OgItem';

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function list(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : [];
}

/**
 * Everything a search should be allowed to match. Titles alone missed the obvious
 * cases: a track's artist or album, a file's real name when the title was replaced
 * by a tag, the folder it lives in, or a photo's description.
 */
export function searchableFields(item: OgItem): string[] {
  const meta = item.metadata;
  const fields = [
    item.title,
    item.mime,
    item.sourcePath ?? '',
    text(meta.fileName),
    text(meta.originalName),
    text(meta.artist),
    text(meta.artists),
    text(meta.albumArtist),
    text(meta.albumartist),
    text(meta.album),
    text(meta.albumTitle),
    text(meta.relativePath),
    text(meta.folder),
    text(meta.volume),
    text(meta.description),
    text(meta.caption),
    text(meta.summary),
    text(meta.notes),
    text(meta.lyrics),
    ...item.tags,
    ...item.collections,
    ...list(meta.genres),
    ...list(meta.genre),
  ];
  if (item.kind === 'note') {
    fields.push(text(meta.body), text(meta.content), text(meta.markdown));
  }
  return fields.filter(Boolean);
}

/**
 * The field list is rebuilt for every item on every filter pass, and a track
 * carries kilobytes of lyrics. Store updates replace item objects instead of
 * mutating them, so the list can be reused for as long as that object lives.
 */
const fieldCache = new WeakMap<OgItem, string[]>();

function cachedFields(item: OgItem): string[] {
  const cached = fieldCache.get(item);
  if (cached) return cached;
  const next = searchableFields(item);
  fieldCache.set(item, next);
  return next;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// One matcher per query, reused for every item in the pass. The pattern has no
// /g flag, so `test` keeps no state between calls.
let lastNeedle: string | null = null;
let lastMatcher: RegExp | null = null;

function matcherFor(needle: string): RegExp {
  if (lastNeedle === needle && lastMatcher) return lastMatcher;
  lastMatcher = new RegExp(escapeRegExp(needle), 'i');
  lastNeedle = needle;
  return lastMatcher;
}

/**
 * Case-insensitive "contains" match across every searchable field.
 *
 * The needle becomes one case-insensitive matcher instead of lowercasing every
 * field of every item: typing a letter used to allocate a lowercased copy of
 * each field (lyrics included) for a library of thousands, several times per
 * keystroke, which is what made search feel sticky on large libraries.
 */
export function matchesSearch(item: OgItem, query: string): boolean {
  const needle = query.trim();
  if (!needle) return true;
  const matcher = matcherFor(needle);
  return cachedFields(item).some((field) => matcher.test(field));
}

/** Single haystack for the token index. */
export function searchableText(item: OgItem): string {
  return cachedFields(item).join(' ');
}
