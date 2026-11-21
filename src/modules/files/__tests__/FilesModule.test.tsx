import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { OgItem } from '../../../types/OgItem';
import type { DocumentFolderScan } from '../../../services/deviceLibrary';
import { useLibraryStore } from '../../../store/useLibraryStore';
import { usePlayerStore } from '../../../store/usePlayerStore';

const mocks = vi.hoisted(() => ({
  platform: 'web' as 'web' | 'capacitor',
  requestMediaDelete: vi.fn(async () => ({ deleted: false, ids: [] as string[] })),
  hasAllFilesAccess: vi.fn(async () => false),
  requestAllFilesAccess: vi.fn(async () => false),
  openFile: vi.fn(async () => undefined),
  readUriBytes: vi.fn(async () => new TextEncoder().encode('# Hello from a text file')),
}));

vi.mock('../../../platform/runtime', () => ({
  getPlatform: () => ({ kind: mocks.platform, filesystem: { readUriBytes: mocks.readUriBytes } }),
}));

vi.mock('../../../platform/capacitor/deviceScanner', () => ({
  deviceScanner: {
    requestMediaDelete: mocks.requestMediaDelete,
    hasAllFilesAccess: mocks.hasAllFilesAccess,
    requestAllFilesAccess: mocks.requestAllFilesAccess,
    openFile: mocks.openFile,
  },
}));

import { FilesModule } from '../FilesModule';

let container: HTMLDivElement;
let root: Root;
const originalUpsertItem = useLibraryStore.getState().upsertItem;

function item(id: string, kind: OgItem['kind'] = 'document', options: Partial<OgItem> = {}): OgItem {
  return {
    id,
    kind,
    title: id,
    mime: 'application/octet-stream',
    size: 1024,
    blobKey: null,
    sourceDevice: 'test',
    createdAt: 0,
    modifiedAt: 0,
    tags: [],
    collections: [],
    flags: { pinned: false, hidden: false, vault: false },
    metadata: {},
    ...options,
  };
}

function mount(items: OgItem[], props: {
  loading?: boolean;
  onScanDevice?: () => Promise<number>;
  onAddDocumentFolder?: () => Promise<DocumentFolderScan>;
} = {}) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(<FilesModule items={items} {...props} />));
}

afterEach(() => {
  act(() => root.unmount());
  useLibraryStore.setState({ upsertItem: originalUpsertItem, items: [] });
  container.remove();
  mocks.platform = 'web';
  mocks.requestMediaDelete.mockClear();
  mocks.requestAllFilesAccess.mockClear();
  mocks.openFile.mockClear();
  mocks.readUriBytes.mockClear();
  vi.restoreAllMocks();
});

describe('FilesModule', () => {
  it('shows loading and empty states, excluding notes, hidden files, and vault items', () => {
    mount([item('A note', 'note'), item('Hidden', 'image', { flags: { pinned: false, hidden: true, vault: false } }), item('Vault', 'video', { flags: { pinned: false, hidden: false, vault: true } })], { loading: true });

    expect(container.textContent).toContain('Loading files…');
    expect(container.textContent).not.toContain('A note');
    expect(container.querySelector('[aria-label="Hidden, Photo"]')).toBeNull();
    expect(container.querySelector('[aria-label="Vault, Video"]')).toBeNull();

    act(() => root.render(<FilesModule items={[]} />));
    expect(container.textContent).toContain('No device files found');
  });

  it('filters by category and title, toggles layout, and opens a selected details view', () => {
    mount([
      item('Holiday photo', 'image', { mime: 'image/jpeg', tags: ['summer'] }),
      item('Meeting audio', 'audio', { mime: 'audio/mpeg' }),
      item('Trip notes', 'note'),
    ]);

    expect(container.querySelectorAll('ul > li')).toHaveLength(2);
    act(() => [...container.querySelectorAll('button')].find((button) => button.textContent === 'Photos')?.click());
    const titleFilter = container.querySelector<HTMLInputElement>('input[aria-label="Filter files by title"]')!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(titleFilter, 'photo');
      titleFilter.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(container.textContent).toContain('Holiday photo');
    expect(container.textContent).not.toContain('Meeting audio');

    act(() => container.querySelector<HTMLButtonElement>('button[aria-label="List view"]')?.click());
    expect(container.querySelector<HTMLButtonElement>('button[aria-label="List view"]')?.getAttribute('aria-pressed')).toBe('true');
    act(() => container.querySelector<HTMLButtonElement>('button[aria-label="Holiday photo, Photo"]')?.click());
    expect(container.querySelector('[aria-label="File details"]')?.textContent).toContain('image/jpeg');
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('summer');
  });

  it('filters by indexed device folder and external media volume and sorts photos by name', () => {
    mount([
      item('z-photo.jpg', 'image', { metadata: { relativePath: 'DCIM/Camera', volume: 'external_primary' } }),
      item('a-photo.jpg', 'image', { metadata: { relativePath: 'Pictures/Trips', volume: 'ABCD-1234' } }),
    ]);

    act(() => container.querySelector<HTMLButtonElement>('button[aria-label="More file options"]')?.click());
    expect(container.querySelector('[aria-label="Filter by device folder"]')).not.toBeNull();
    expect(container.querySelector('[aria-label="Filter by storage location"]')).not.toBeNull();
    act(() => [...container.querySelectorAll('button')].find((button) => button.textContent === 'Photos')?.click());
    const sort = container.querySelector<HTMLSelectElement>('select[aria-label="Sort files"]')!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set?.call(sort, 'name');
      sort.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const photos = [...container.querySelectorAll<HTMLButtonElement>('button[aria-label$=", Photo"]')];
    expect(photos.map((button) => button.getAttribute('aria-label'))).toEqual(['a-photo.jpg, Photo', 'z-photo.jpg, Photo']);
    const volume = container.querySelector<HTMLSelectElement>('select[aria-label="Filter by storage location"]')!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set?.call(volume, 'ABCD-1234');
      volume.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(container.textContent).toContain('a-photo.jpg');
    expect(container.textContent).not.toContain('z-photo.jpg');
  });

  it('moves files to reversible OG Trash without deleting originals', async () => {
    const report = item('report.pdf');
    const upsert = vi.fn(async (stored: OgItem) => useLibraryStore.setState({ items: [stored] }));
    useLibraryStore.setState({ upsertItem: upsert });
    mount([report]);
    act(() => container.querySelector<HTMLButtonElement>('button[aria-label="report.pdf, Document"]')?.click());
    act(() => [...container.querySelectorAll('button')].find((button) => button.textContent?.includes('Move to OG Trash'))?.click());
    act(() => [...container.querySelectorAll('button')].find((button) => button.textContent?.trim() === 'Move to trash')?.click());
    expect(upsert).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'report.pdf', collections: ['OG Trash'] }));
    const trashed = useLibraryStore.getState().items[0];
    const restored = await import('../../../services/trash').then(({ restoreFromOgTrash }) => restoreFromOgTrash(trashed));
    expect(restored.collections).toEqual([]);
    await act(async () => root.render(<FilesModule items={[trashed]} />));
    act(() => [...container.querySelectorAll('button')].find((button) => button.textContent?.trim() === 'OG Trash')?.click());
    expect(container.textContent).toContain('OG Trash (original files unchanged)');
    expect(container.textContent).toContain('report.pdf');
  });

  it('automatically scans device media and reports permission errors', async () => {
    let finishScan!: (count: number) => void;
    const onScanDevice = vi.fn(() => new Promise<number>((resolve) => { finishScan = resolve; }));
    mount([], { onScanDevice });

    expect(onScanDevice).toHaveBeenCalledOnce();
    expect(container.textContent).toContain('Scanning device files…');
    await act(async () => finishScan(4));
    expect(container.textContent).not.toContain('Scanning device files…');

    const deniedScan = vi.fn(async () => { throw new Error('Media permission denied'); });
    await act(async () => root.render(<FilesModule items={[]} onScanDevice={deniedScan} />));
    expect(container.querySelector('[role="alert"]')?.textContent).toContain('Media permission denied');
  });

  it('shows hidden files only in the dedicated Hidden category and keeps vault items excluded', () => {
    mount([
      item('Visible photo', 'image'),
      item('Dotfile', 'document', {
        flags: { pinned: false, hidden: true, vault: false },
        metadata: { hiddenReason: 'dotfile' },
      }),
      item('Vault photo', 'image', {
        flags: { pinned: false, hidden: true, vault: true },
      }),
    ]);

    expect(container.textContent).not.toContain('Dotfile');
    expect(container.textContent).not.toContain('Vault photo');
    act(() => [...container.querySelectorAll('button')].find((button) => button.textContent === 'Hidden')?.click());
    expect(container.textContent).toContain('Dotfile');
    expect(container.textContent).toContain('dotfile');
    expect(container.textContent).not.toContain('Visible photo');
    expect(container.textContent).not.toContain('Vault photo');
  });

  it('explains partial scans from inaccessible locations', () => {
    mount([
      item('Accessible photo', 'image', {
        metadata: { scanWarnings: ['Document folder content://provider/tree/locked could not be read.'] },
      }),
    ]);

    expect(container.textContent).toContain('Some locations were only partially scanned.');
    expect(container.textContent).toContain('content://provider/tree/locked');
  });

  it('discloses extension-based media classification without promising playback support', () => {
    mount([
      item('movie.mkv', 'video', {
        mime: 'application/octet-stream',
        metadata: { kindInferredFromExtension: true },
      }),
    ]);

    act(() => container.querySelector<HTMLButtonElement>('button[aria-label="movie.mkv, Video"]')?.click());
    expect(container.querySelector('[aria-label="File details"]')?.textContent).toContain('Playback support depends on this device and its codecs.');
  });

  it('opens text files in the in-app text viewer instead of the details panel', async () => {
    mocks.platform = 'capacitor';
    mount([item('notes.md', 'document', { mime: 'text/markdown', sourcePath: 'content://files/notes.md' })]);

    act(() => container.querySelector<HTMLButtonElement>('button[aria-label="notes.md, Document"]')?.click());
    await act(async () => undefined);

    expect(mocks.readUriBytes).toHaveBeenCalledWith('content://files/notes.md');
    expect(container.textContent).toContain('Hello from a text file');
    expect(container.querySelector('button[aria-label="Close text viewer"]')).not.toBeNull();
  });

  it('explains that no app can open a format and still offers share and details', async () => {
    mocks.platform = 'capacitor';
    mocks.openFile.mockRejectedValueOnce(new Error('No installed app can open this file format.'));
    mount([item('scene.blend', 'document', { mime: 'application/octet-stream', sourcePath: 'content://files/scene.blend' })]);

    await act(async () => {
      container.querySelector<HTMLButtonElement>('button[aria-label="scene.blend, Document"]')?.click();
    });

    expect(mocks.openFile).toHaveBeenCalledWith('content://files/scene.blend', 'application/octet-stream');
    expect(container.textContent).toContain('No installed app can open this file format.');
    expect(container.textContent).toContain('Share file');
    expect(container.textContent).toContain('content://files/scene.blend');
  });

  it('reviews only exact photo hash matches, prevents removing every copy, and requires explicit confirmation', () => {
    const hash = 'a'.repeat(64);
    mount([
      item('photo-a.jpg', 'image', { sourcePath: 'content://media/external/images/media/1', metadata: { sha256: hash } }),
      item('photo-b.jpg', 'image', { sourcePath: 'content://media/external/images/media/2', metadata: { sha256: hash } }),
      item('same-size-different-content.jpg', 'image', { size: 1024, metadata: { sha256: 'b'.repeat(64) } }),
    ]);

    act(() => [...container.querySelectorAll('button')].find((button) => button.textContent === 'Duplicates')?.click());
    expect(container.textContent).toContain('2 identical photos');
    expect(container.textContent).not.toContain('same-size-different-content.jpg');
    expect(container.textContent).toContain('File names and sizes are never used as proof.');

    const checkboxes = container.querySelectorAll<HTMLInputElement>('input[type="checkbox"][aria-label$="for removal"]');
    act(() => checkboxes[0].click());
    act(() => checkboxes[1].click());
    expect(container.textContent).toContain('Keep at least one photo');
    expect(container.textContent).toContain('1 selected for removal');
    expect(container.querySelector<HTMLButtonElement>('button')?.textContent).not.toBe('Continue to Android confirmation');
    expect([...container.querySelectorAll('button')].find((button) => button.textContent === 'Review removal')?.disabled).toBe(true);
    expect(container.textContent).toContain('Removal is available only for Android MediaStore photos.');
  });

  it('sends explicitly selected Android photos through system confirmation and leaves them when canceled', async () => {
    mocks.platform = 'capacitor';
    const hash = 'a'.repeat(64);
    mount([
      item('photo-a.jpg', 'image', { sourcePath: 'content://media/external/images/media/1', metadata: { sha256: hash } }),
      item('photo-b.jpg', 'image', { sourcePath: 'content://media/external/images/media/2', metadata: { sha256: hash } }),
    ]);

    act(() => [...container.querySelectorAll('button')].find((button) => button.textContent === 'Duplicates')?.click());
    const checkbox = container.querySelector<HTMLInputElement>('input[type="checkbox"][aria-label="Select photo-a.jpg for removal"]')!;
    act(() => checkbox.click());
    act(() => [...container.querySelectorAll('button')].find((button) => button.textContent === 'Review removal')?.click());
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('Nothing is removed unless you approve the system prompt.');

    await act(async () => {
      [...container.querySelectorAll('button')].find((button) => button.textContent === 'Continue to Android confirmation')?.click();
    });

    expect(mocks.requestMediaDelete).toHaveBeenCalledWith({ uris: ['content://media/external/images/media/1'] });
    expect(container.textContent).toContain('Android canceled the request. No photos were removed.');
    expect(container.textContent).toContain('2 identical photos');
  });

  it('updates the library only after Android confirms selected photo removal', async () => {
    mocks.platform = 'capacitor';
    mocks.requestMediaDelete.mockResolvedValueOnce({ deleted: true, ids: ['photo-a.jpg'] });
    const removeItem = vi.spyOn(useLibraryStore.getState(), 'removeItem').mockResolvedValue();
    const hash = 'a'.repeat(64);
    mount([
      item('photo-a.jpg', 'image', { sourcePath: 'content://media/external/images/media/1', metadata: { sha256: hash } }),
      item('photo-b.jpg', 'image', { sourcePath: 'content://media/external/images/media/2', metadata: { sha256: hash } }),
    ]);

    act(() => [...container.querySelectorAll('button')].find((button) => button.textContent === 'Duplicates')?.click());
    act(() => container.querySelector<HTMLInputElement>('input[aria-label="Select photo-a.jpg for removal"]')?.click());
    act(() => [...container.querySelectorAll('button')].find((button) => button.textContent === 'Review removal')?.click());
    await act(async () => {
      [...container.querySelectorAll('button')].find((button) => button.textContent === 'Continue to Android confirmation')?.click();
    });

    expect(removeItem).toHaveBeenCalledWith('photo-a.jpg');
    expect(container.textContent).toContain('Removed 1 selected photo after Android confirmation.');
  });

  it('shows a live preview in the details panel for videos, not just photos', () => {
    mount([item('Trip video', 'video', { mime: 'video/mp4' })]);
    act(() => container.querySelector<HTMLButtonElement>('button[aria-label="Trip video, Video"]')?.click());
    // MediaArtwork renders a generated cover for videos even without device art;
    // the old code only ever showed the static icon box for non-photos.
    const details = container.querySelector('[aria-label="File details"]');
    expect(details?.querySelector('img')).not.toBeNull();
  });

  it('keeps thumbnails on list-view rows for photos and videos', () => {
    mount([
      item('a-photo.jpg', 'image', { mime: 'image/jpeg' }),
      item('b-clip.mp4', 'video', { mime: 'video/mp4' }),
    ]);
    act(() => container.querySelector<HTMLButtonElement>('button[aria-label="List view"]')?.click());
    const rows = [...container.querySelectorAll('button[aria-label$=", Photo"], button[aria-label$=", Video"]')];
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row.querySelector('[class*="aspect-square"]')).not.toBeNull();
    }
  });

  it('renders thumbnails in duplicate group rows', () => {
    const hash = 'b'.repeat(64);
    mount([
      item('dup-a.jpg', 'image', { mime: 'image/jpeg', metadata: { sha256: hash } }),
      item('dup-b.jpg', 'image', { mime: 'image/jpeg', metadata: { sha256: hash } }),
    ]);
    act(() => [...container.querySelectorAll('button')].find((button) => button.textContent === 'Duplicates')?.click());
    const rows = container.querySelectorAll('input[aria-label^="Select dup-"]');
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row.closest('li')?.querySelector('[class*="aspect-square"]')).not.toBeNull();
    }
  });

  it('opens delete confirmation without surfacing the details panel', () => {
    mocks.platform = 'capacitor';
    mount([item('photo.jpg', 'image', {
      mime: 'image/jpeg',
      sourcePath: 'content://media/external/images/10',
    })]);
    const tile = container.querySelector<HTMLButtonElement>('button[aria-label="photo.jpg, Photo"]');
    expect(tile).not.toBeNull();
    act(() => tile!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })));

    const deleteAction = [...container.querySelectorAll('button')].find((button) =>
      button.textContent?.includes('Delete photo from device'),
    );
    expect(deleteAction).toBeDefined();
    act(() => deleteAction!.click());

    expect(container.querySelector('[aria-labelledby="delete-photo-title"]')).not.toBeNull();
    expect(container.querySelector('[aria-label="photo.jpg details"]')).toBeNull();
  });

  it('plays a video on tap instead of only opening details', () => {
    const play = vi.spyOn(usePlayerStore.getState(), 'play').mockImplementation(() => undefined);
    mount([item('clip.mp4', 'video', { mime: 'video/mp4', sourcePath: 'content://media/external/video/9' })]);
    act(() => container.querySelector<HTMLButtonElement>('button[aria-label="clip.mp4, Video"]')?.click());
    expect(play).toHaveBeenCalledTimes(1);
    play.mockRestore();
  });
});
