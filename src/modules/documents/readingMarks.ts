import type { OgItem } from '../../types/OgItem';

export interface ReadingMark {
  page: number;
  text: string;
  createdAt: number;
}

export type HighlightColor = 'gold' | 'mint' | 'rose' | 'blue';

export interface ReadingHighlight {
  page: number;
  text: string;
  color: HighlightColor;
  createdAt: number;
}

export interface ReadingBookmark {
  page: number;
  createdAt: number;
}

const HIGHLIGHT_COLORS: HighlightColor[] = ['gold', 'mint', 'rose', 'blue'];

function isMark(value: unknown): value is ReadingMark {
  if (typeof value !== 'object' || value === null) return false;
  const mark = value as Record<string, unknown>;
  return typeof mark.page === 'number' && typeof mark.text === 'string';
}

function isHighlight(value: unknown): value is ReadingHighlight {
  if (!isMark(value)) return false;
  const highlight = value as unknown as Record<string, unknown>;
  return HIGHLIGHT_COLORS.includes(highlight.color as HighlightColor);
}

function isBookmark(value: unknown): value is ReadingBookmark {
  if (typeof value !== 'object' || value === null) return false;
  const bookmark = value as Record<string, unknown>;
  return typeof bookmark.page === 'number';
}

export function marksFrom(item: OgItem): ReadingMark[] {
  const stored = item.metadata?.readingMarks;
  return Array.isArray(stored) ? stored.filter(isMark) : [];
}

export function highlightsFrom(item: OgItem): ReadingHighlight[] {
  const stored = item.metadata?.readingHighlights;
  return Array.isArray(stored) ? stored.filter(isHighlight) : [];
}

export function bookmarksFrom(item: OgItem): ReadingBookmark[] {
  const stored = item.metadata?.readerBookmarks;
  return Array.isArray(stored) ? stored.filter(isBookmark) : [];
}

export function withReadingState(item: OgItem, page: number, marks: ReadingMark[]): OgItem {
  return { ...item, metadata: { ...item.metadata, readerPage: page, readingMarks: marks } };
}

export function withHighlights(item: OgItem, highlights: ReadingHighlight[]): OgItem {
  return { ...item, metadata: { ...item.metadata, readingHighlights: highlights } };
}

export function withBookmarks(item: OgItem, bookmarks: ReadingBookmark[]): OgItem {
  return { ...item, metadata: { ...item.metadata, readerBookmarks: bookmarks } };
}

export function highlightColorValue(color: HighlightColor): string {
  switch (color) {
    case 'gold': return '#e7bb4a';
    case 'mint': return '#6fbf9b';
    case 'rose': return '#dc8c8c';
    case 'blue': return '#7fa8d8';
  }
}
