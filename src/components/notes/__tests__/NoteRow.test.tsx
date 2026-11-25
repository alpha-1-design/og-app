import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, click, findButton, render } from '../../../test/reactHarness';
import type { OgItem } from '../../../types/OgItem';
import { NoteRow } from '../NoteRow';

const note: OgItem = {
  id: 'note-1',
  kind: 'note',
  title: 'Groceries',
  mime: 'text/markdown',
  size: 12,
  blobKey: null,
  sourceDevice: 'local',
  createdAt: 0,
  modifiedAt: 0,
  tags: [],
  collections: [],
  flags: { pinned: false, hidden: false, vault: false },
  metadata: { body: 'Milk and bread' },
};

function props(overrides: Partial<Parameters<typeof NoteRow>[0]> = {}) {
  return {
    item: note,
    query: '',
    selected: false,
    bulkSelected: false,
    selectionMode: false,
    trash: false,
    onOpen: vi.fn(),
    onTogglePin: vi.fn(),
    onDelete: vi.fn(),
    onRestore: vi.fn(),
    onDestroy: vi.fn(),
    onToggleSelect: vi.fn(),
    ...overrides,
  };
}

describe('NoteRow delete motion', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    cleanup();
  });

  it('folds the note before it leaves for the trash', () => {
    const handlers = props();
    const view = render(<NoteRow {...handlers} />);

    click(findButton(view, 'More actions'));
    click(findButton(view, /Delete/));

    // The row is still on screen mid-fold, drawn as two paper halves.
    expect(handlers.onDelete).not.toHaveBeenCalled();
    const fold = document.querySelector('[data-note-fold="true"]');
    expect(fold).not.toBeNull();
    expect(fold?.querySelector('.og-fold-flap')).not.toBeNull();
    expect(fold?.querySelector('.og-fold-back')).not.toBeNull();

    act(() => vi.advanceTimersByTime(700));
    expect(handlers.onDelete).toHaveBeenCalledTimes(1);
  });

  it('does not start a second fold while one is running', () => {
    const handlers = props();
    const view = render(<NoteRow {...handlers} />);
    click(findButton(view, 'More actions'));
    click(findButton(view, /Delete/));
    // The menu is gone during the fold, so a second Delete cannot be reached.
    expect(findButton(view, /Delete/)).toBeNull();
    act(() => vi.advanceTimersByTime(700));
    expect(handlers.onDelete).toHaveBeenCalledTimes(1);
  });
});
