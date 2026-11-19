import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import type { OgItem } from '../../../types/OgItem';
import { SearchModule } from '../SearchModule';

let container: HTMLDivElement;
let root: Root;

function item(id: string, kind: OgItem['kind'] = 'note'): OgItem {
  return {
    id,
    kind,
    title: id,
    mime: 'text/plain',
    size: 10,
    blobKey: null,
    sourceDevice: 'test',
    createdAt: 0,
    modifiedAt: 0,
    tags: [],
    collections: [],
    flags: { pinned: false, hidden: false, vault: false },
    metadata: {},
  };
}

function mount(element: React.ReactNode) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(element));
}

function search(query: string) {
  const input = container.querySelector<HTMLInputElement>('[aria-label="Search library"]');
  if (!input) throw new Error('Search input is missing');
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  if (!setter) throw new Error('Input value setter is missing');
  setter.call(input, query);
  act(() => input.dispatchEvent(new Event('input', { bubbles: true })));
}

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('SearchModule', () => {
  it('updates local results as the query changes and groups matches by kind', () => {
    mount(<SearchModule items={[item('Amber note'), item('Amber recording', 'audio'), item('Blue note')]} />);

    search('amber');

    expect(container.textContent).toContain('Notes · 1');
    expect(container.textContent).toContain('Audio · 1');
    expect(container.textContent).toContain('Amber note');
    expect(container.textContent).toContain('Amber recording');
    expect(container.textContent).not.toContain('Blue note');
  });

  it('keeps trashed notes out of recently added items', () => {
    const active = item('Active note');
    const trashed = { ...item('Trashed note'), metadata: { deletedAt: 10 } };
    mount(<SearchModule items={[active, trashed]} />);

    expect(container.textContent).toContain('Active note');
    expect(container.textContent).not.toContain('Trashed note');
  });

  it('opens a selected search result through the provided item handler', () => {
    const onOpen = vi.fn();
    const note = item('Amber note');
    mount(<SearchModule items={[note]} onOpen={onOpen} />);
    search('Amber');

    act(() => container.querySelector<HTMLButtonElement>('[aria-label="Open Amber note"]')?.click());

    expect(onOpen).toHaveBeenCalledWith(note);
  });

  it('clears the query and shows loading and no-result states', () => {
    mount(<SearchModule items={[item('Amber note')]} />);
    search('missing');
    expect(container.textContent).toContain('No results for “missing”');

    act(() => {
      container.querySelector<HTMLButtonElement>('[aria-label="Clear search"]')?.click();
    });
    expect(container.textContent).toContain('Search everything');

    act(() => root.render(<SearchModule items={[]} loading />));
    expect(container.textContent).toContain('Loading library…');
  });
});
