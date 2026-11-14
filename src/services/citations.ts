import type { OgItem } from '../types/OgItem';

export type CitationStyle = 'abnt' | 'apa' | 'mla';

export interface CitationSource {
  title: string;
  authors: string[];
  year?: number;
  publisher?: string;
  place?: string;
  edition?: string;
}

export interface CitationEntry extends CitationSource {
  style: CitationStyle;
  page?: number;
  text: string;
  createdAt: number;
}

const surname = (name: string): string => {
  const parts = name.trim().split(/\s+/);
  return (parts.length > 1 ? parts[parts.length - 1] : name).toUpperCase();
};

const givenNames = (name: string): string => {
  const parts = name.trim().split(/\s+/);
  return parts.length > 1 ? parts.slice(0, -1).join(' ') : name;
};

const initials = (name: string): string =>
  name
    .trim()
    .split(/\s+/)
    .map((part) => `${part[0]?.toUpperCase() ?? ''}.`)
    .join(' ');

const withPage = (text: string, page?: number): string => (page ? text.replace(/\.$/, `, p. ${page}.`) : text);

export function buildCitation(source: CitationSource, style: CitationStyle, page?: number): string {
  const title = source.title || 'Sem título';
  const year = source.year ?? new Date().getFullYear();
  const publisher = source.publisher ?? 's.n.';
  const place = source.place ?? 's.l.';

  if (style === 'abnt') {
    const authors = source.authors.map((name) => `${surname(name)}, ${givenNames(name)}`).join('; ');
    const head = authors ? `${authors}. ` : '';
    return withPage(`${head}${title}. ${place}: ${publisher}, ${year}.`, page);
  }

  if (style === 'apa') {
    const authors = source.authors.map((name) => `${surname(name)}, ${initials(givenNames(name))}`).join(', ');
    return `${authors ? `${authors} ` : ''}(${year}). ${title}. ${publisher}.`;
  }

  const first = source.authors[0];
  if (!first) return `${title}. ${publisher}, ${year}.`;
  if (source.authors.length === 1) return `${surname(first)}, ${givenNames(first)}. ${title}. ${publisher}, ${year}.`;
  const rest = source.authors.slice(1).map((name) => name.trim()).join(', and ');
  return `${surname(first)}, ${givenNames(first)}, and ${rest}. ${title}. ${publisher}, ${year}.`;
}

export function citationSourceFrom(item: OgItem): CitationSource {
  const metadata = item.metadata as Record<string, unknown>;
  const authorsRaw = metadata.authors;
  return {
    title: item.title || 'Sem título',
    authors: Array.isArray(authorsRaw) ? authorsRaw.filter((value): value is string => typeof value === 'string') : [],
    year: typeof metadata.year === 'number' ? metadata.year : new Date(item.modifiedAt).getFullYear(),
    publisher: typeof metadata.publisher === 'string' ? metadata.publisher : undefined,
    place: typeof metadata.place === 'string' ? metadata.place : undefined,
  };
}

export function citationsFrom(item: OgItem): CitationEntry[] {
  const stored = item.metadata?.citations;
  return Array.isArray(stored) ? (stored as CitationEntry[]) : [];
}

export function withCitation(item: OgItem, entry: CitationEntry): OgItem {
  const current = citationsFrom(item);
  if (current.some((existing) => existing.style === entry.style && existing.text === entry.text)) return item;
  return { ...item, metadata: { ...item.metadata, citations: [...current, entry] } };
}