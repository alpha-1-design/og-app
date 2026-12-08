import type { OgItem } from '../types/OgItem';
import { parseQuery, type Facet, type ParsedQuery } from './search/queryParser';
import { matchesSearch, searchableText } from './search/fields';
import { frecencyScore, highlight, type Highlight, type Touch } from './search/ranking';

export interface SearchHit {
  item: OgItem;
  score: number;
  highlights: Highlight[];
}

export interface SearchResults {
  hits: SearchHit[];
  groups: Record<string, { count: number; items: OgItem[] }>;
  total: number;
}

interface SearchOptions {
  limit?: number;
  now?: number;
}

const STOPWORDS = new Set(['the', 'a', 'an', 'and', 'or', 'of', 'to', 'in', 'on', 'for', 'with']);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token && !STOPWORDS.has(token));
}

function haystack(item: OgItem): string {
  return searchableText(item);
}

function facetValue(item: OgItem, key: string): string | number | boolean | undefined {
  switch (key) {
    case 'kind':
      return item.kind;
    case 'tag':
      return item.tags.join(' ');
    case 'path':
      return item.sourcePath ?? '';
    case 'artist':
      return String(item.metadata.artist ?? '');
    case 'album':
      return String(item.metadata.album ?? '');
    case 'before':
    case 'after':
      return item.createdAt;
    case 'size':
      return item.size;
    case 'duration':
      return Number(item.metadata.duration ?? 0);
    case 'pinned':
      return item.flags.pinned;
    case 'hidden':
      return item.flags.hidden;
    case 'vault':
      return item.flags.vault;
    case 'duplicate':
      return Boolean(item.flags.duplicateOf);
    default:
      return undefined;
  }
}

function compareFacet(value: string | number | boolean, raw: string): boolean {
  const match = /^(>=|<=|>|<)?\s*(.+)$/.exec(raw);
  const op = match?.[1] ?? '';
  const operand = match?.[2] ?? raw;

  if (typeof value === 'boolean') return value === (operand === 'true' || operand === 'yes');
  if (typeof value === 'number') {
    const target = parseFloat(operand);
    if (Number.isNaN(target)) return false;
    if (op === '>') return value > target;
    if (op === '<') return value < target;
    if (op === '>=') return value >= target;
    if (op === '<=') return value <= target;
    return value === target;
  }
  return value.toLowerCase().includes(operand.toLowerCase());
}

function matchesFacets(item: OgItem, facets: Facet[]): boolean {
  return facets.every((facet) => {
    const value = facetValue(item, facet.key);
    if (value === undefined || facet.value === '') return true;
    return facet.negated ? !compareFacet(value, facet.value) : compareFacet(value, facet.value);
  });
}

function matchesText(item: OgItem, query: ParsedQuery): boolean {
  // Field-by-field through the cached matcher instead of lowercasing the whole
  // haystack: a library of lyrics re-allocated every lyric sheet per keystroke.
  return (
    query.phrases.every((phrase) => matchesSearch(item, phrase)) &&
    query.excluded.every((term) => !matchesSearch(item, term))
  );
}

export class LibraryIndex {
  private items = new Map<string, OgItem>();
  private postings = new Map<string, Set<string>>();
  private touches = new Map<string, Touch>();

  add(item: OgItem): void {
    this.remove(item.id);
    this.items.set(item.id, item);
    for (const token of new Set(tokenize(haystack(item)))) {
      const ids = this.postings.get(token) ?? new Set<string>();
      ids.add(item.id);
      this.postings.set(token, ids);
    }
  }

  addAll(items: OgItem[]): void {
    items.forEach((item) => this.add(item));
  }

  /**
   * Brings the index in line with the library without touching the items that
   * did not change. Rebuilding from scratch on every store update re-tokenized
   * every note body and lyric sheet, so a progress save every ten seconds while
   * music played re-indexed the whole library behind the search screen.
   */
  sync(items: OgItem[]): void {
    const seen = new Set<string>();
    for (const item of items) {
      seen.add(item.id);
      if (this.items.get(item.id) === item) continue;
      this.add(item);
    }
    for (const id of [...this.items.keys()]) {
      if (!seen.has(id)) this.remove(id);
    }
  }

  remove(id: string): void {
    const item = this.items.get(id);
    if (!item) return;
    for (const token of tokenize(haystack(item))) {
      const ids = this.postings.get(token);
      ids?.delete(id);
      if (ids?.size === 0) this.postings.delete(token);
    }
    this.items.delete(id);
  }

  touch(id: string, now = Date.now()): void {
    const prev = this.touches.get(id);
    this.touches.set(id, { count: (prev?.count ?? 0) + 1, at: now });
  }

  recents(now = Date.now(), limit = 10): OgItem[] {
    return [...this.touches.entries()]
      .map(([id, touch]) => ({ item: this.items.get(id), score: frecencyScore(touch, now) }))
      .filter((entry): entry is { item: OgItem; score: number } => Boolean(entry.item))
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map((entry) => entry.item);
  }

  search(raw: string, options: SearchOptions = {}): SearchResults {
    const now = options.now ?? Date.now();
    const limit = options.limit ?? 50;
    const matched = new Map<string, SearchHit>();

    for (const alternative of raw.trim().split(/\s+OR\s+/i).filter(Boolean)) {
      const query = parseQuery(alternative);
      for (const item of this.candidates(query)) {
        // Trash is a Notes-only surface: deleted or hidden notes must never
        // leak into global search, even when hidden device files are opted in.
        if (item.kind === 'note' && (item.flags.hidden || typeof item.metadata.deletedAt === 'number')) continue;
        const explicitlyIncludesHidden = query.facets.some(
          (facet) => facet.key === 'hidden' && !facet.negated && compareFacet(item.flags.hidden, facet.value),
        );
        if (item.flags.hidden && !explicitlyIncludesHidden) continue;
        if (!matchesText(item, query) || !matchesFacets(item, query.facets)) continue;
        const hit: SearchHit = {
          item,
          score: this.score(query, item, now),
          highlights: highlight(item.title, [...query.terms, ...query.phrases]),
        };
        const existing = matched.get(item.id);
        if (!existing || hit.score > existing.score) matched.set(item.id, hit);
      }
    }

    const hits = [...matched.values()].sort((a, b) => b.score - a.score).slice(0, limit);

    const groups: SearchResults['groups'] = {};
    for (const hit of matched.values()) {
      const group = (groups[hit.item.kind] ??= { count: 0, items: [] });
      group.count += 1;
      if (group.items.length < 8) group.items.push(hit.item);
    }

    return { hits, groups, total: matched.size };
  }

  private candidates(query: ParsedQuery): OgItem[] {
    if (query.terms.length === 0) return [...this.items.values()];
    const sets = query.terms.map((term) => this.postings.get(term) ?? new Set<string>());
    const [first, ...rest] = sets;
    const ids = [...first].filter((id) => rest.every((set) => set.has(id)));
    return ids.map((id) => this.items.get(id)).filter((item): item is OgItem => Boolean(item));
  }

  private score(query: ParsedQuery, item: OgItem, now: number): number {
    const title = item.title.toLowerCase();
    let score = 1 + frecencyScore(this.touches.get(item.id) ?? { count: 0, at: now }, now);
    if (query.terms.some((term) => title.startsWith(term))) score += 2;
    if (item.flags.pinned) score += 0.5;
    return score;
  }
}
