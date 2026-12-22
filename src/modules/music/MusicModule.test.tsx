import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { OgItem } from '../../types/OgItem';
import { changeInput, changeSelect, cleanup, click, findButton, findHeading, findSection, findText, render, rerender } from '../../test/reactHarness';
import { MusicModule } from './MusicModule';
import { createMediaOrganizationStore } from '../../store/useMediaOrganizationStore';

afterEach(cleanup);

function audioItem(id: string, title: string, album: string, artist: string, createdAt: number, genre: string): OgItem {
  return {
    id,
    kind: 'audio',
    title,
    mime: 'audio/flac',
    size: 1024,
    blobKey: null,
    sourceDevice: 'phone',
    createdAt,
    modifiedAt: createdAt,
    tags: [],
    collections: [],
    flags: { pinned: false, hidden: false, vault: false },
    metadata: { album, artist, duration: 183, genre },
  };
}

describe('MusicModule', () => {
  it('keeps chat voice notes out of Songs until the voice-note filter is chosen', () => {
    const pttOne = { ...audioItem('ptt-1', 'PTT-20261121-1044-12', '', '', 20, ''), sourcePath: 'content://media/external/audio/1' };
    const pttTwo = { ...audioItem('ptt-2', 'PTT-20261121-1050-13', '', '', 30, ''), sourcePath: 'content://media/external/audio/2' };
    const song = audioItem('song-1', 'Real Song', 'Album', 'Artist', 10, 'Jazz');
    const root = render(<MusicModule items={[pttOne, pttTwo, song]} />);

    expect(findText(root, '1 track')).not.toBeNull();
    expect(findText(root, 'Real Song')).not.toBeNull();
    expect(findText(root, 'PTT-20261121-1044-12')).toBeNull();

    click(findButton(root, 'Voice notes 2'));
    expect(findText(root, 'PTT-20261121-1044-12')).not.toBeNull();
    expect(findText(root, 'Real Song')).toBeNull();
  });

  it('groups album tracks, sorts them, filters by genre, and clears no-result searches', () => {
    const items = [
      audioItem('1', 'Blue in Green', 'Kind of Blue', 'Miles Davis', 20, 'Jazz'),
      audioItem('2', 'So What', 'Kind of Blue', 'Miles Davis', 30, 'Jazz'),
      audioItem('3', 'Come Together', 'Abbey Road', 'The Beatles', 10, 'Rock'),
    ];
    const root = render(<MusicModule items={items} />);
    // Songs is the default flat list; album headings live in the Albums view.
    click(findButton(root, 'albums'));

    expect(findHeading(root, 'Kind of Blue')).not.toBeNull();
    expect(findText(root, '2 tracks')).not.toBeNull();
    const album = findSection(root, 'Kind of Blue');
    const tracks = () => [...album!.querySelectorAll<HTMLButtonElement>('button[aria-label^="View details for"]')];
    expect(tracks()[0].getAttribute('aria-label')).toBe('View details for So What');
    changeSelect(root.querySelector('select[aria-label="Sort music"]'), 'title');
    expect(tracks()[0].getAttribute('aria-label')).toBe('View details for Blue in Green');

    click(findButton(root, 'Jazz'));
    expect(findText(root, 'Abbey Road')).toBeNull();
    changeInput(root.querySelector('input[type="search"]'), 'missing song');
    expect(findHeading(root, 'No music matches those filters')).not.toBeNull();
    click(findButton(root, 'Clear search and filters'));
    expect(findHeading(root, 'Kind of Blue')).not.toBeNull();
    expect(findHeading(root, 'Abbey Road')).not.toBeNull();
  });

  it('shows circular artist banners and opens all of that artist’s songs', () => {
    const items = [
      audioItem('1', 'Blue in Green', 'Kind of Blue', 'Miles Davis', 20, 'Jazz'),
      audioItem('2', 'So What', 'Kind of Blue', 'Miles Davis', 30, 'Jazz'),
      audioItem('3', 'Come Together', 'Abbey Road', 'The Beatles', 10, 'Rock'),
    ];
    const onPlay = vi.fn();
    const root = render(<MusicModule items={items} onPlay={onPlay} />);

    const rail = findSection(root, 'Artists');
    expect(rail).not.toBeNull();
    expect(rail!.querySelectorAll('button[aria-label^="Open artist"]').length).toBe(2);
    expect(rail!.querySelector('.rounded-full')).not.toBeNull();

    click(findButton(root, 'Open artist Miles Davis'));
    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog?.getAttribute('aria-labelledby')).toBe('artist-sheet-title');
    expect(dialog?.textContent).toContain('Miles Davis');
    expect(dialog?.textContent).toContain('Blue in Green');
    expect(dialog?.textContent).toContain('So What');
    expect(dialog?.textContent).not.toContain('Come Together');

    click(findButton(root, 'Play So What by Miles Davis'));
    expect(onPlay).toHaveBeenCalledWith(items[1], [items[1], items[0]]);
    click(findButton(root, 'Close artist'));
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it('shows circular artists in the Artists view instead of a flat list', () => {
    const items = [
      audioItem('1', 'Real Song', 'Album', 'Artist One', 10, 'Jazz'),
      audioItem('2', 'Other Song', 'Record', 'Artist Two', 20, 'Jazz'),
    ];
    const root = render(<MusicModule items={items} />);

    click(findButton(root, 'artists'));
    const grid = findSection(root, 'Artists');
    expect(grid).not.toBeNull();
    expect(grid!.querySelectorAll('button[aria-label^="Open artist"]').length).toBe(2);
    expect(root.querySelector('section[aria-label="Featured album"]')).toBeNull();
    click(findButton(grid!, 'Open artist Artist Two'));
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('Other Song');
    expect(document.querySelector('[role="dialog"]')?.textContent).not.toContain('Real Song');
  });

  it('opens accessible details and invokes selection and playback callbacks', () => {
    const item = audioItem('1', 'Blue in Green', 'Kind of Blue', 'Miles Davis', 20, 'Jazz');
    const onSelect = vi.fn();
    const onPlay = vi.fn();
    const root = render(<MusicModule items={[item]} onSelect={onSelect} onPlay={onPlay} />);

    click(findButton(root, 'Details for Blue in Green'));
    expect(onSelect).toHaveBeenCalledWith(item);
    expect(document.querySelector('[role="dialog"]')?.getAttribute('aria-labelledby')).toBe('media-detail-title');
    click(findButton(root, 'Close details'));
    click(findButton(root, 'Play Blue in Green'));
    expect(onPlay).toHaveBeenCalledWith(item, [item]);
  });

  it('distinguishes loading from first-use empty and announces unavailable playback', async () => {
    const root = render(<MusicModule items={[]} loading />);
    expect(root.querySelector('[role="status"]')?.textContent).toContain('Loading music');
    expect(findHeading(root, 'No albums yet')).toBeNull();

    rerender(root, <MusicModule items={[]} />);
    expect(findHeading(root, 'No music yet')).not.toBeNull();
    const onScanDevice = vi.fn(async () => 3);
    rerender(root, <MusicModule items={[]} onScanDevice={onScanDevice} />);
    await act(async () => {
      click(findButton(root, 'Scan device'));
      await Promise.resolve();
    });
    expect(onScanDevice).toHaveBeenCalledOnce();
    expect(findText(root, 'Found 3 device files.')).not.toBeNull();

    rerender(root, <MusicModule items={[]} onScanDevice={async () => { throw new Error('Permission denied'); }} />);
    await act(async () => {
      click(findButton(root, 'Scan device'));
      await Promise.resolve();
    });
    expect(root.querySelector('[role="alert"]')?.textContent).toBe('Permission denied');

    rerender(root, <MusicModule items={[audioItem('1', 'Blue in Green', 'Kind of Blue', 'Miles Davis', 20, 'Jazz')]} />);
    click(findButton(root, 'View details for Blue in Green'));
    expect(findButton(root, 'Playback unavailable')?.hasAttribute('disabled')).toBe(true);
    expect(findText(root, 'Playback is unavailable until a player is connected.')).not.toBeNull();
  });

  it('offers retry for load errors', () => {
    const onRetry = vi.fn();
    const root = render(<MusicModule items={[]} error="Index unavailable" onRetry={onRetry} />);
    expect(root.querySelector('[role="alert"]')?.textContent).toContain('Index unavailable');
    click(findButton(root, 'Try again'));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it('keeps indexed audio regardless of extension and lets users create and assign local categories', async () => {
    const item = audioItem('raw-audio', 'Unknown recording', 'Unsorted', 'Unknown artist', 20, 'Ambient');
    item.mime = 'application/octet-stream';
    const organizationStore = createMediaOrganizationStore({
      load: vi.fn().mockResolvedValue([]),
      save: vi.fn().mockResolvedValue(undefined),
      remove: vi.fn().mockResolvedValue(undefined),
    });
    organizationStore.setState({ initialized: true });
    let updatedItem: OgItem | undefined;
    const onUpdateItem = vi.fn(async (updated: OgItem) => { updatedItem = updated; });
    const root = render(<MusicModule items={[item]} organizationStore={organizationStore} onUpdateItem={onUpdateItem} />);

    expect(findButton(root, 'View details for Unknown recording')).not.toBeNull();
    expect(findButton(root, 'Details for Unknown recording')).not.toBeNull();

    click(findButton(root, 'Manage'));
    changeInput(document.querySelector("#organization-name"), 'Night listening');
    changeSelect(document.querySelector("#organization-kind"), 'category');
    await act(async () => {
      click(findButton(root, 'Create category'));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(findButton(root, 'Filter to category Night listening')).not.toBeNull();
    click(findButton(root, 'Close organization manager'));
    click(findButton(root, 'View details for Unknown recording'));
    const checkbox = document.querySelector<HTMLInputElement>('[role="dialog"] input[type="checkbox"]');
    expect(checkbox).not.toBeNull();
    await act(async () => {
      checkbox!.click();
      await Promise.resolve();
    });
    expect(onUpdateItem).toHaveBeenCalledWith(expect.objectContaining({ organizationIds: [expect.any(String)] }));
    expect(updatedItem?.organizationIds).toHaveLength(1);
    click(findButton(root, 'Close details'));
    rerender(root, <MusicModule items={[updatedItem!]} organizationStore={organizationStore} onUpdateItem={onUpdateItem} />);
    click(findButton(root, 'Filter to category Night listening'));
    expect(findButton(root, 'View details for Unknown recording')).not.toBeNull();
  });
});
