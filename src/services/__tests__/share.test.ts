import { afterEach, describe, expect, it, vi } from 'vitest';
import type { OgItem } from '../../types/OgItem';
import { shareBlockReason, shareDraftFor, shareItem, shareItemFile, shareTextFor } from '../share';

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

  it('includes the body for notes and never leaks local paths for media', () => {
    expect(shareTextFor(note())).toBe('Today\n\nhello world');
    const media = { ...note(), kind: 'image' as const, sourcePath: '/Users/dell/secret/photo.jpg' };
    expect(shareTextFor(media)).toBe('Today\n\nShared from OG. The original file stays on this device.');
    expect(shareTextFor(media)).not.toContain('/Users/dell');
  });

  it('lets the sender exclude a note body from the preview', () => {
    expect(shareDraftFor(note(), false).text).toBe('Today');
    expect(shareDraftFor(note()).filename).toBe('Today.md');
  });

  it('does not silently downgrade failed actual-file sharing to sharing a path-free text draft', async () => {
    vi.stubGlobal('navigator', { share: vi.fn().mockResolvedValue(undefined), canShare: vi.fn(() => false) });
    const media = { ...note(), kind: 'image' as const, sourcePath: 'https://files.example/photo.jpg' };

    await expect(shareItemFile(media, shareDraftFor(media))).resolves.toBe('unavailable');
    expect(navigator.share).not.toHaveBeenCalled();
  });

  it('blocks vault items from the share sheet', async () => {
    expect(shareBlockReason(note())).toBeNull();
    expect(shareBlockReason({ ...note(), flags: { ...note().flags, vault: true } })).toContain('private vault');
    await expect(shareItem({ ...note(), flags: { ...note().flags, vault: true } })).resolves.toBe('unavailable');
  });
});
