import type { OgItem } from '../../types/OgItem';
import type { NoteInput, NotePatch, NoteSort } from './notes.types';

export const NOTE_MIME = 'text/markdown';

export function uid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `n_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function bodyOf(item: OgItem): string {
  const body = item.metadata.body;
  return typeof body === 'string' ? body : '';
}

export function byteSize(text: string): number {
  return new TextEncoder().encode(text).length;
}

export function firstLineTitle(body: string): string {
  for (const raw of body.split('\n')) {
    const line = raw.replace(/^#+\s+/, '').trim();
    if (line) return line.length > 120 ? `${line.slice(0, 117)}…` : line;
  }
  return 'Untitled note';
}

const TAG_RE = /(?:^|[\s(])#([A-Za-z][\w/-]*)/g;

export function parseTags(body: string): string[] {
  const tags: string[] = [];
  for (const match of body.matchAll(TAG_RE)) {
    if (!tags.includes(match[1])) tags.push(match[1]);
  }
  return tags;
}

export function removeTag(body: string, tag: string): string {
  const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return body
    .replace(new RegExp(`(^|[\\s(])#${escaped}(?=$|[\\s).,;:!?])`, 'g'), '$1')
    .replace(/(\S)[ \t]{2,}/g, '$1 ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n');
}

export function wordCount(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

export function readingTime(words: number): number {
  return Math.max(1, Math.round(words / 200));
}

export function openTaskCount(body: string): number {
  return (body.match(/^\s*[-*+]\s+\[ \]\s+/gm) ?? []).length;
}

export function isTrashed(item: OgItem): boolean {
  return item.flags.hidden || typeof item.metadata.deletedAt === 'number';
}

export function makeNote(input: NoteInput, now = Date.now()): OgItem {
  const body = input.body;
  const title = input.title?.trim() || firstLineTitle(body);
  const tags = input.tags ?? parseTags(body);
  const words = wordCount(body);
  return {
    id: uid(),
    kind: 'note',
    title,
    mime: NOTE_MIME,
    size: byteSize(body),
    blobKey: null,
    sourceDevice: 'local',
    createdAt: now,
    modifiedAt: now,
    tags,
    collections: [],
    flags: { pinned: input.pinned ?? false, hidden: false, vault: false },
    metadata: {
      ...input.metadata,
      body,
      words,
      readingTime: readingTime(words),
    },
  };
}

export function applyPatch(item: OgItem, patch: NotePatch, now = Date.now()): OgItem {
  const body = patch.body ?? bodyOf(item);
  const title = patch.title !== undefined ? patch.title.trim() || firstLineTitle(body) : item.title;
  const tags = patch.tags ?? (patch.body !== undefined ? parseTags(body) : item.tags);
  const words = wordCount(body);
  return {
    ...item,
    title,
    tags,
    size: byteSize(body),
    modifiedAt: now,
    flags: {
      ...item.flags,
      pinned: patch.pinned ?? item.flags.pinned,
      hidden: patch.hidden ?? item.flags.hidden,
    },
    metadata: {
      ...item.metadata,
      ...patch.metadata,
      body,
      words,
      readingTime: readingTime(words),
    },
  };
}

export function sortNotes(items: OgItem[], sort: NoteSort): OgItem[] {
  const sorted = [...items];
  if (sort === 'title') sorted.sort((a, b) => a.title.localeCompare(b.title));
  else if (sort === 'created') sorted.sort((a, b) => b.createdAt - a.createdAt);
  else sorted.sort((a, b) => b.modifiedAt - a.modifiedAt);
  return sorted;
}

export function relativeDate(ts: number, now = Date.now()): string {
  const diff = Math.max(0, now - ts);
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  if (hours < 24 * 7) return new Date(ts).toLocaleDateString(undefined, { weekday: 'short' });
  const then = new Date(ts);
  const sameYear = then.getFullYear() === new Date(now).getFullYear();
  return then.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
}

export function dailyKey(date = new Date()): string {
  const m = `${date.getMonth() + 1}`.padStart(2, '0');
  const d = `${date.getDate()}`.padStart(2, '0');
  return `${date.getFullYear()}-${m}-${d}`;
}

export function dailyLabel(date = new Date()): string {
  return date.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

export function isDaily(item: OgItem): boolean {
  return typeof item.metadata.dailyDate === 'string';
}

export function findDaily(items: OgItem[], key = dailyKey()): OgItem | undefined {
  return items.find((item) => item.metadata.dailyDate === key);
}

export function dailyTemplate(label = dailyLabel()): string {
  return `# ${label}\n\n## Tasks\n\n- [ ] \n\n## Notes\n\n`;
}

export interface QueryTokens {
  terms: string[];
  tags: string[];
  excludeTerms: string[];
  excludeTags: string[];
  todo: boolean;
  pinned: boolean;
  before?: number;
  after?: number;
}

export function parseQuery(raw: string): QueryTokens {
  const tokens: QueryTokens = {
    terms: [],
    tags: [],
    excludeTerms: [],
    excludeTags: [],
    todo: false,
    pinned: false,
  };
  const re = /"([^"]*)"|(#[\w/-]+)|(@todo)|(is:pinned)|((?:before|after):\S+)|(-\S+)|(\S+)/g;
  for (const match of raw.matchAll(re)) {
    const [, phrase, tag, todo, pinned, date, excluded, word] = match;
    if (phrase !== undefined && phrase) tokens.terms.push(phrase);
    else if (tag) tokens.tags.push(tag.slice(1));
    else if (todo) tokens.todo = true;
    else if (pinned) tokens.pinned = true;
    else if (date) {
      const [op, value] = date.split(':');
      const time = Date.parse(value);
      if (!Number.isNaN(time)) {
        if (op === 'before') tokens.before = time;
        else tokens.after = time;
      }
    } else if (excluded) {
      const value = excluded.slice(1);
      if (value.startsWith('#')) tokens.excludeTags.push(value.slice(1));
      else tokens.excludeTerms.push(value);
    } else if (word) tokens.terms.push(word);
  }
  return tokens;
}

export function fuzzyIncludes(text: string, term: string): boolean {
  const haystack = text.toLowerCase();
  const needle = term.toLowerCase();
  if (!needle) return true;
  if (haystack.includes(needle)) return true;
  if (needle.length < 3) return false;
  let i = 0;
  for (const char of haystack) {
    if (char === needle[i]) i += 1;
    if (i === needle.length) return true;
  }
  return false;
}

export function matchesQuery(item: OgItem, raw: string): boolean {
  const query = parseQuery(raw);
  if (query.pinned && !item.flags.pinned) return false;
  if (query.todo && openTaskCount(bodyOf(item)) === 0) return false;
  if (query.before !== undefined && item.modifiedAt >= query.before) return false;
  if (query.after !== undefined && item.modifiedAt <= query.after) return false;

  const itemTags = item.tags.map((tag) => tag.toLowerCase());
  for (const tag of query.tags) {
    if (!itemTags.includes(tag.toLowerCase())) return false;
  }
  for (const tag of query.excludeTags) {
    if (itemTags.includes(tag.toLowerCase())) return false;
  }

  if (query.terms.length > 0 || query.excludeTerms.length > 0) {
    const haystack = `${item.title}\n${bodyOf(item)}\n${item.tags.join(' ')}`;
    for (const term of query.terms) {
      if (!fuzzyIncludes(haystack, term)) return false;
    }
    for (const term of query.excludeTerms) {
      if (fuzzyIncludes(haystack, term)) return false;
    }
  }
  return true;
}

export function filterNotes(items: OgItem[], raw: string): OgItem[] {
  const query = raw.trim();
  if (!query) return items;
  return items.filter((item) => matchesQuery(item, query));
}

export interface Backlink {
  id: string;
  title: string;
  excerpt: string;
}

const WIKI_LINK_RE = /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g;

/** Notes that link to `note` with a [[wikilink]], with the sentence around the mention. */
export function findBacklinks(items: OgItem[], note: OgItem): Backlink[] {
  const target = note.title.trim().toLowerCase();
  if (!target) return [];
  const found: Backlink[] = [];
  for (const item of items) {
    if (item.id === note.id || isTrashed(item)) continue;
    const body = bodyOf(item);
    let match: RegExpExecArray | null;
    let hit: number | null = null;
    WIKI_LINK_RE.lastIndex = 0;
    while ((match = WIKI_LINK_RE.exec(body)) !== null) {
      if (match[1].trim().toLowerCase() === target) {
        hit = match.index;
        break;
      }
    }
    if (hit === null) continue;
    const start = Math.max(0, body.lastIndexOf('\n', hit) + 1);
    const end = body.indexOf('\n', hit);
    const line = body.slice(start, end === -1 ? body.length : end);
    found.push({ id: item.id, title: item.title || 'Untitled', excerpt: snippet(line, 120) });
  }
  return found;
}

export function tagCounts(items: OgItem[]): Array<{ tag: string; count: number }> {
  const counts = new Map<string, number>();
  for (const item of items) {
    for (const tag of item.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

export function stripMarkdown(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[\[([^\]]*)\]\]/g, '$1')
    .replace(/^#+\s*/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+\.\s+/gm, '')
    .replace(/^\s*\|/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/_([^_]+)_/g, '$1')
    .replace(/~~([^~]+)~~/g, '$1')
    .replace(/^---$/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function snippet(body: string, max = 140): string {
  const plain = stripMarkdown(body);
  return plain.length > max ? `${plain.slice(0, max - 1)}…` : plain;
}

/**
 * Preview text for rows/cards that already show the note title: strips a
 * duplicated leading heading/title (including "Recipe: Foo" vs "Foo") and
 * leftover checkbox markers so previews start with actual content.
 */
export function noteExcerpt(body: string, title = '', max = 140): string {
  const normalizedTitle = title.trim().toLocaleLowerCase();
  const titleCore = normalizedTitle.replace(/^[^:]{2,20}:\s*/, '').trim();
  const lines = body.replace(/\r\n/g, '\n').split('\n');
  let start = 0;
  while (start < lines.length && !lines[start].trim()) start += 1;
  if (start < lines.length) {
    const first = stripMarkdown(lines[start]).toLocaleLowerCase();
    if (
      first &&
      (first === normalizedTitle || (titleCore.length >= 3 && first === titleCore))
    ) {
      start += 1;
    }
  }
  const rest = lines
    .slice(start)
    .join('\n')
    .replace(/^\s*[-*+]\s+\[[ xX]\]\s*/gm, '')
    .replace(/\[[ xX]\]\s*/g, '');
  return snippet(rest, max);
}

export function highlightParts(
  text: string,
  raw: string,
): Array<{ text: string; match: boolean }> {
  const terms = parseQuery(raw).terms.filter((term) => term.length > 0);
  const term = terms.find((candidate) => text.toLowerCase().includes(candidate.toLowerCase()));
  if (!term) return [{ text, match: false }];
  const index = text.toLowerCase().indexOf(term.toLowerCase());
  const before = text.slice(0, index);
  const match = text.slice(index, index + term.length);
  const after = text.slice(index + term.length);
  return [
    ...(before ? [{ text: before, match: false }] : []),
    { text: match, match: true },
    ...(after ? [{ text: after, match: false }] : []),
  ];
}

export function lineAtOffset(text: string, offset: number): number {
  let line = 0;
  for (let i = 0; i < offset && i < text.length; i += 1) {
    if (text[i] === '\n') line += 1;
  }
  return line;
}

export function toggleTaskLine(line: string): string {
  const match = line.match(/^(\s*)([-*+])(\s+)\[([ xX])\](.*)$/);
  if (!match) return line;
  const [, indent, bullet, space, checked, rest] = match;
  const next = checked === ' ' ? 'x' : ' ';
  return `${indent}${bullet}${space}[${next}]${rest}`;
}

export function toggleTaskAtLine(text: string, line: number): string {
  const lines = text.split('\n');
  if (line < 0 || line >= lines.length) return text;
  lines[line] = toggleTaskLine(lines[line]);
  return lines.join('\n');
}
