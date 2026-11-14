import type { OgItem } from '../../types/OgItem';

export interface ReadingMark {
  page: number;
  text: string;
  createdAt: number;
}

function isMark(value: unknown): value is ReadingMark {
  if (typeof value !== 'object' || value === null) return false;
  const mark = value as Record<string, unknown>;
  return typeof mark.page === 'number' && typeof mark.text === 'string';
}

export function marksFrom(item: OgItem): ReadingMark[] {
  const stored = item.metadata?.readingMarks;
  return Array.isArray(stored) ? stored.filter(isMark) : [];
}

export function withReadingState(item: OgItem, page: number, marks: ReadingMark[]): OgItem {
  return { ...item, metadata: { ...item.metadata, readerPage: page, readingMarks: marks } };
}