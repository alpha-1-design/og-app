import { describe, expect, it } from 'vitest';
import type { OgItem } from '../../../types/OgItem';
import {
  bookmarksFrom,
  highlightsFrom,
  marksFrom,
  withBookmarks,
  withHighlights,
  withReadingState,
} from '../readingMarks';

const item = (metadata: OgItem['metadata'] = {}): OgItem => ({
  id: 'doc-1',
  kind: 'document',
  title: 'Thesis',
  mime: 'application/pdf',
  size: 2048,
  blobKey: null,
  sourceDevice: 'local',
  createdAt: 1,
  modifiedAt: 2,
  tags: [],
  collections: [],
  flags: { pinned: false, hidden: false, vault: false },
  metadata,
});

describe('marksFrom', () => {
  it('returns an empty list when nothing is stored', () => {
    expect(marksFrom(item())).toEqual([]);
  });

  it('keeps valid marks and drops malformed entries', () => {
    const stored = [
      { page: 3, text: 'Key argument', createdAt: 99 },
      { page: 'x', text: 7 },
      null,
    ];
    expect(marksFrom(item({ readingMarks: stored }))).toEqual([{ page: 3, text: 'Key argument', createdAt: 99 }]);
  });
});

describe('withReadingState', () => {
  it('saves the page and marks without touching other metadata', () => {
    const next = withReadingState(item({ hiddenReason: 'nothing' }), 12, [{ page: 12, text: 'Note', createdAt: 5 }]);
    expect(next.metadata.readerPage).toBe(12);
    expect(next.metadata.hiddenReason).toBe('nothing');
    expect(next.metadata.readingMarks).toHaveLength(1);
  });
});

describe('bookmarks and highlights', () => {
  it('round-trips bookmarks without losing other reading state', () => {
    const stored = withBookmarks(withReadingState(item(), 4, []), [{ page: 4, createdAt: 20 }]);
    expect(bookmarksFrom(stored)).toEqual([{ page: 4, createdAt: 20 }]);
    expect(stored.metadata.readerPage).toBe(4);
  });

  it('keeps only highlights with a known colour', () => {
    const stored = withHighlights(item(), [
      { page: 2, text: 'A line', color: 'mint', createdAt: 7 },
      { page: 3, text: 'Bad colour', color: 'rainbow' as never, createdAt: 8 },
    ]);
    expect(highlightsFrom(stored)).toEqual([{ page: 2, text: 'A line', color: 'mint', createdAt: 7 }]);
  });
});