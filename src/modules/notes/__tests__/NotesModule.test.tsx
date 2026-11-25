import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { NotesModule } from '../NotesModule';
import { createNotesDataSource, MemoryNotesStorage } from '../notesDataSource';
import { makeNote } from '../notesUtils';

let container: HTMLDivElement;
let root: Root;

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('NotesModule', () => {
  it('renders the list, pinned section and editor from an injected data source', async () => {
    const storage = new MemoryNotesStorage();
    const note = makeNote({ body: '# Smoke\n\n- [ ] task #work', pinned: true });
    await storage.persist([note]);
    const source = createNotesDataSource({ storage, seedWelcome: false });

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    await act(async () => {
      root.render(<NotesModule dataSource={source} initialNoteId={note.id} />);
    });

    const text = container.textContent ?? '';
    expect(text).toContain('Smoke');
    expect(text).toContain('#work');
    expect(text).toContain('Pinned');
    expect(text).toContain('Preview');
    expect(text).toContain('Saved locally');
  });

  it('moves a note to Trash from its row menu without opening it', async () => {
    const storage = new MemoryNotesStorage();
    const note = makeNote({ body: 'Pin without opening' });
    await storage.persist([note]);
    const source = createNotesDataSource({ storage, seedWelcome: false });

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    await act(async () => root.render(<NotesModule dataSource={source} />));
    await act(async () => container.querySelectorAll<HTMLButtonElement>('[aria-label="More actions"]')[0]?.click());
    expect(container.querySelector('[aria-label="Note title"]')).toBeNull();
    await act(async () => {
      Array.from(container.querySelectorAll<HTMLButtonElement>('button'))
        .find((button) => button.textContent?.trim() === 'Delete')
        ?.click();
    });

    expect(container.querySelector('[aria-label="Note body"]')).toBeNull();
    // The row folds like paper first; the note reaches Trash when the fold lands.
    expect(container.querySelector('[data-note-fold="true"]')).not.toBeNull();
    await act(async () => new Promise((resolve) => setTimeout(resolve, 750)));

    expect(container.querySelector('[data-note-fold="true"]')).toBeNull();
    expect(container.textContent).toContain('Trash · 1');
    expect(container.textContent).toContain('Note moved to Trash');
  });

  it('requires confirmation before permanently deleting a trashed note', async () => {
    const storage = new MemoryNotesStorage();
    const note = { ...makeNote({ body: 'Permanent delete safety' }), flags: { pinned: false, hidden: true, vault: false } };
    await storage.persist([note]);
    const source = createNotesDataSource({ storage, seedWelcome: false });

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    await act(async () => root.render(<NotesModule dataSource={source} />));
    await act(async () => {
      Array.from(container.querySelectorAll<HTMLButtonElement>('button'))
        .find((button) => button.textContent?.includes('Trash'))
        ?.click();
    });
    await act(async () => container.querySelectorAll<HTMLButtonElement>('[aria-label="More actions"]')[0]?.click());
    await act(async () => {
      Array.from(container.querySelectorAll<HTMLButtonElement>('button'))
        .find((button) => button.textContent?.includes('Delete forever'))
        ?.click();
    });

    expect(document.querySelector('[role="alertdialog"]')?.textContent).toContain('cannot be restored');
    expect(await source.list()).toHaveLength(1);

    await act(async () => {
      document.querySelector<HTMLButtonElement>('[role="alertdialog"] button:last-child')?.click();
    });
    expect(await source.list()).toHaveLength(0);
  });

  it('returns to the list immediately when deleting the open note', async () => {
    const storage = new MemoryNotesStorage();
    const note = makeNote({ body: 'Delete this open note' });
    await storage.persist([note]);
    const source = createNotesDataSource({ storage, seedWelcome: false });

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    await act(async () => root.render(<NotesModule dataSource={source} initialNoteId={note.id} />));
    const actionButtons = container.querySelectorAll<HTMLButtonElement>('[aria-label="More actions"]');
    await act(async () => actionButtons[actionButtons.length - 1]?.click());
    await act(async () => {
      // The toolbar menu is portalled to <body> so it clears the header's scroll box.
      Array.from(document.querySelectorAll<HTMLButtonElement>('button'))
        .find((button) => button.textContent?.trim() === 'Delete note')
        ?.click();
    });

    expect(container.querySelector('[aria-label="Note body"]')).toBeNull();
    expect(container.textContent).toContain('No note selected');
  });
});
