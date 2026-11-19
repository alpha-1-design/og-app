import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { OgItem } from '../../../types/OgItem';
import { HomeModule } from '../HomeModule';

let container: HTMLDivElement;
let root: Root;

function item(
  id: string,
  kind: OgItem['kind'] = 'note',
  options: {
    size?: number;
    modifiedAt?: number;
    flags?: Partial<OgItem['flags']>;
    progress?: OgItem['progress'];
    metadata?: OgItem['metadata'];
  } = {},
): OgItem {
  return {
    id,
    kind,
    title: id,
    mime: 'text/plain',
    size: options.size ?? 0,
    blobKey: null,
    sourceDevice: 'test',
    createdAt: 0,
    modifiedAt: options.modifiedAt ?? 0,
    tags: [],
    collections: [],
    flags: { pinned: false, hidden: false, vault: false, ...options.flags },
    ...(options.progress ? { progress: options.progress } : {}),
    metadata: options.metadata ?? {},
  };
}

function mount(items: OgItem[], onNavigate = vi.fn(), onPlay?: (item: OgItem) => void) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(<HomeModule items={items} onNavigate={onNavigate} onPlay={onPlay} />));
  return onNavigate;
}

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('HomeModule', () => {
  it('shows a scan-first welcome state with quick search and device scanning actions', () => {
    const onNavigate = mount([]);

    expect(container.textContent).toContain('Your library is empty');
    expect(container.textContent).not.toContain('No pinned notes yet');
    expect(container.querySelector('[aria-labelledby="library-heading"]')).toBeNull();
    act(() => container.querySelector<HTMLButtonElement>('button[aria-label="Open Notes"]')?.click());
    act(() => container.querySelector<HTMLButtonElement>('button[aria-label="Open Search"]')?.click());
    act(() => [...container.querySelectorAll<HTMLButtonElement>('button')].find((button) => button.textContent?.trim() === 'Scan this device')?.click());
    expect(onNavigate).toHaveBeenCalledWith('notes');
    expect(onNavigate).toHaveBeenCalledWith('search');
    expect(onNavigate).toHaveBeenCalledWith('files');
  });

  it('treats a library containing only hidden, trashed, or vault items as empty', () => {
    mount([
      item('Hidden', 'note', { flags: { hidden: true } }),
      item('Trashed note', 'note', { metadata: { deletedAt: 123 } }),
      item('Vault', 'video', { flags: { vault: true } }),
    ]);

    expect(container.textContent).toContain('Your library is empty');
  });

  it('summarizes visible items, sorts pinned and recent items, and routes recent items by kind', () => {
    const onNavigate = mount([
      item('Older pin', 'note', { size: 512, modifiedAt: 1, flags: { pinned: true } }),
      item('Newer pin', 'note', { size: 512, modifiedAt: 2, flags: { pinned: true } }),
      item('Recent image', 'image', { size: 1024, modifiedAt: 4 }),
      item('Hidden', 'note', { size: 2048, flags: { hidden: true } }),
      item('Vault', 'video', { size: 4096, flags: { vault: true } }),
    ]);

    const library = container.querySelector('[aria-labelledby="library-heading"]');
    expect(library?.textContent).toContain('3');
    expect(library?.textContent).toContain('2 KB');
    const recent = container.querySelector('[aria-labelledby="recent-heading"]');
    expect(recent?.textContent).not.toContain('Hidden');
    expect(recent?.textContent).not.toContain('Vault');
    expect(container.textContent?.indexOf('Newer pin')).toBeLessThan(container.textContent?.indexOf('Older pin') ?? 0);
    expect(recent?.textContent?.indexOf('Recent image')).toBeLessThan(recent?.textContent?.indexOf('Newer pin') ?? 0);

    act(() => container.querySelector<HTMLButtonElement>('button[aria-label="Open Recent image in files"]')?.click());
    expect(onNavigate).toHaveBeenCalledWith('files');
  });

  it('shows sticky notes in a compact horizontal rail instead of stacking vertically', () => {
    const notes = [
      item('Sticky one', 'note', { metadata: { sticky: true, body: 'First' }, modifiedAt: 3 }),
      item('Sticky two', 'note', { metadata: { sticky: true, body: 'Second' }, modifiedAt: 2 }),
      item('Sticky three', 'note', { metadata: { sticky: true, body: 'Third' }, modifiedAt: 1 }),
      item('Regular note', 'note'),
    ];
    mount(notes);

    const rail = container.querySelector('[aria-labelledby="sticky-board-title"] > div:last-child');
    expect(rail?.className).toContain('overflow-x-auto');
    expect(rail?.className).toContain('snap-x');
    expect(rail?.querySelectorAll('button')).toHaveLength(3);
    expect(rail?.textContent).not.toContain('Regular note');
    expect(rail?.querySelector('button')?.className).toContain('shrink-0');
  });

  it('resumes a continue-watching video directly from Home', () => {
    const onPlay = vi.fn();
    const video = item('Film', 'video', {
      progress: { pos: 120, updatedAt: 1 },
      metadata: { duration: 900 },
    });
    mount([video], vi.fn(), onPlay);

    act(() => container.querySelector<HTMLButtonElement>('[aria-label="Continue watching Film"]')?.click());

    expect(onPlay).toHaveBeenCalledWith(video);
  });

  it('shows each library kind on the home snapshot and opens its surface', () => {
    const onNavigate = mount([
      item('Note', 'note'),
      item('Track', 'audio'),
      item('Film', 'video'),
      item('Photo', 'image'),
      item('Document', 'document'),
    ]);

    expect(container.querySelector('[aria-label="Open Notes"]')?.textContent).toContain('1');
    expect(container.querySelector('[aria-label="Open Music"]')?.textContent).toContain('1');
    expect(container.querySelector('[aria-label="Open Movies"]')?.textContent).toContain('1');
    expect(container.querySelector('[aria-label="Open Photos"]')?.textContent).toContain('1');
    expect(container.querySelector('[aria-label="Open Documents"]')?.textContent).toContain('1');

    act(() => container.querySelector<HTMLButtonElement>('[aria-label="Open Music"]')?.click());
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="Open Movies"]')?.click());
    expect(onNavigate).toHaveBeenCalledWith('music');
    expect(onNavigate).toHaveBeenCalledWith('movies');
  });
});
