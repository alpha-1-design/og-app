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
  options: { size?: number; modifiedAt?: number; flags?: Partial<OgItem['flags']> } = {},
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
    metadata: {},
  };
}

function mount(items: OgItem[], onNavigate = vi.fn()) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(<HomeModule items={items} onNavigate={onNavigate} />));
  return onNavigate;
}

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('HomeModule', () => {
  it('shows a scan-first welcome state with quick search and device scanning actions', () => {
    const onNavigate = mount([]);

    expect(container.textContent).toContain('Start with a scan');
    expect(container.textContent).toContain('0 items');
    expect(container.textContent).toContain('0 B');
    expect(container.textContent).not.toContain('Your library is empty');
    expect(container.textContent).not.toContain('No pinned notes yet');
    act(() => container.querySelector<HTMLButtonElement>('button[aria-label="Open Notes"]')?.click());
    act(() => container.querySelector<HTMLButtonElement>('button[aria-label="Open Search"]')?.click());
    act(() => [...container.querySelectorAll<HTMLButtonElement>('button')].find((button) => button.textContent?.trim() === 'Scan this device')?.click());
    expect(onNavigate).toHaveBeenCalledWith('notes');
    expect(onNavigate).toHaveBeenCalledWith('search');
    expect(onNavigate).toHaveBeenCalledWith('files');
  });

  it('treats a library containing only hidden items as empty', () => {
    mount([item('Hidden', 'note', { flags: { hidden: true } }), item('Vault', 'video', { flags: { vault: true } })]);

    expect(container.textContent).toContain('Start with a scan');
    expect(container.textContent).toContain('0 items');
  });

  it('summarizes visible items, sorts pinned and recent items, and routes recent items by kind', () => {
    const onNavigate = mount([
      item('Older pin', 'note', { size: 512, modifiedAt: 1, flags: { pinned: true } }),
      item('Newer pin', 'note', { size: 512, modifiedAt: 2, flags: { pinned: true } }),
      item('Recent image', 'image', { size: 1024, modifiedAt: 4 }),
      item('Hidden', 'note', { size: 2048, flags: { hidden: true } }),
      item('Vault', 'video', { size: 4096, flags: { vault: true } }),
    ]);

    expect(container.textContent).toContain('3 items');
    expect(container.textContent).toContain('2 KB');
    const recent = container.querySelector('[aria-labelledby="recent-heading"]');
    expect(recent?.textContent).not.toContain('Hidden');
    expect(recent?.textContent).not.toContain('Vault');
    expect(container.textContent?.indexOf('Newer pin')).toBeLessThan(container.textContent?.indexOf('Older pin') ?? 0);
    expect(recent?.textContent?.indexOf('Recent image')).toBeLessThan(recent?.textContent?.indexOf('Newer pin') ?? 0);

    act(() => container.querySelector<HTMLButtonElement>('button[aria-label="Open Recent image in files"]')?.click());
    expect(onNavigate).toHaveBeenCalledWith('files');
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
