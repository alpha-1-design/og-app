import { afterEach, describe, expect, it, vi } from 'vitest';
import type { OgItem } from '../../types/OgItem';
import { shareItem, shareTextFor } from '../share';

function note(): OgItem {
  return {
    id: 'n1',
    kind: 'note',
    title: 'Today',
    mime: 'text/markdown',
    size: 8,
    blobKey: null,
    sourceDevice: 'local',
    createdAt: 0,
    modifiedAt: 0,
    tags: [],
    collections: [],
    flags: { pinned: false, hidden: false, vault: false },
    metadata: { body: 'hello world' },
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('shareItem', () => {
  it('uses the system share sheet when available', async () => {
    vi.stubGlobal('navigator', { share: vi.fn().mockResolvedValue(undefined) });
    await expect(shareItem(note())).resolves.toBe('shared');
  });

  it('falls back to the clipboard when sharing is unavailable or fails', async () => {
    vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
    await expect(shareItem(note())).resolves.toBe('copied');

    vi.stubGlobal('navigator', { share: vi.fn().mockRejectedValue(new Error('nope')), clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
    await expect(shareItem(note())).resolves.toBe('copied');
  });

  it('reports cancellation without copying', async () => {
    const abort = new DOMException('cancelled', 'AbortError');
    vi.stubGlobal('navigator', { share: vi.fn().mockRejectedValue(abort), clipboard: { writeText: vi.fn() } });
    await expect(shareItem(note())).resolves.toBe('unavailable');
  });

  it('includes the body for notes and just the title otherwise', () => {
    expect(shareTextFor(note())).toBe('Today\n\nhello world');
    expect(shareTextFor({ ...note(), kind: 'image' })).toBe('Today');
  });
});
