import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { OgItem } from '../../types/OgItem';
import { changeInput, changeSelect, cleanup, click, findButton, findHeading, findSection, findText, pressEscape, render, rerender } from '../../test/reactHarness';
import { MoviesModule } from './MoviesModule';
import { createMediaOrganizationStore } from '../../store/useMediaOrganizationStore';

afterEach(cleanup);

function videoItem(overrides: Partial<OgItem> = {}): OgItem {
  return {
    id: 'arrival',
    kind: 'video',
    title: 'Arrival',
    mime: 'video/mp4',
    size: 2048,
    blobKey: null,
    sourceDevice: 'tablet',
    createdAt: 20,
    modifiedAt: 20,
    tags: [],
    collections: [],
    flags: { pinned: false, hidden: false, vault: false },
    metadata: { year: 2016, duration: 7200, genre: 'Science fiction', resolution: '1080p' },
    ...overrides,
  };
}

describe('MoviesModule', () => {
  it('shows resume details, plays on tap and keeps details one button away', () => {
    const item = videoItem({ progress: { pos: 1395, updatedAt: 30 } });
    const onSelect = vi.fn();
    const onPlay = vi.fn();
    const root = render(<MoviesModule items={[item]} onSelect={onSelect} onPlay={onPlay} />);

    expect(findHeading(root, 'Continue watching')).not.toBeNull();
    expect([...root.querySelectorAll('*')].filter((element) => element.childElementCount === 0 && element.textContent?.trim() === 'Resume 23:15')).toHaveLength(2);

    // Like a song, tapping the poster plays it instead of opening a sheet.
    click(findButton(root, 'Resume Arrival'));
    expect(onPlay).toHaveBeenCalledWith(item, [item]);
    expect(onSelect).not.toHaveBeenCalled();
    expect(document.querySelector('[role="dialog"]')).toBeNull();

    click(findButton(root, 'Details for Arrival'));
    expect(onSelect).toHaveBeenCalledWith(item);
    expect(document.querySelector('[role="dialog"]')?.getAttribute('aria-labelledby')).toBe('media-detail-title');
    expect(findText(root, '1080p')).not.toBeNull();
    click(findButton(root, 'Resume'));
    expect(onPlay).toHaveBeenCalledTimes(2);
  });

  it('labels a card as details only when nothing can play it', () => {
    const root = render(<MoviesModule items={[videoItem()]} onSelect={vi.fn()} />);
    expect(findButton(root, 'View details for Arrival')).not.toBeNull();
    expect(findButton(root, 'Details for Arrival')).toBeNull();
    expect(findButton(root, 'Play Arrival')).toBeNull();
  });

  it('filters by watch status and genre and returns focus after closing details', async () => {
    const items = [
      videoItem({ id: 'arrival', progress: { pos: 1395, updatedAt: 30 } }),
      videoItem({ id: 'dune', title: 'Dune', metadata: { year: 2021, duration: 9300, genre: 'Science fiction' } }),
      videoItem({ id: 'comedy', title: 'The Grand Budapest Hotel', metadata: { year: 2014, duration: 5940, genre: 'Comedy' } }),
    ];
    const root = render(<MoviesModule items={items} />);

    click(findButton(root, 'In progress'));
    expect(root.querySelectorAll('button[aria-label="View details for Arrival"]')).toHaveLength(2);
    expect(findButton(root, 'View details for Dune')).toBeNull();
    click(findButton(root, 'All'));
    click(findButton(root, 'Science fiction'));
    expect(findButton(root, 'View details for The Grand Budapest Hotel')).toBeNull();

    const trigger = root.querySelector<HTMLButtonElement>('button[aria-label="View details for Arrival"]');
    expect(trigger).not.toBeNull();
    trigger!.focus();
    click(trigger);
    pressEscape();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('separates loading, empty, filtered, and error states', () => {
    const root = render(<MoviesModule items={[]} loading />);
    expect(root.querySelector('[role="status"]')?.textContent).toContain('Loading movies');
    rerender(root, <MoviesModule items={[]} />);
    expect(findHeading(root, 'Your video shelf is empty')).not.toBeNull();

    rerender(root, <MoviesModule items={[videoItem()]} />);
    changeInput(root.querySelector('input[type="search"]'), 'no match');
    expect(findHeading(root, 'No movies match those filters')).not.toBeNull();
    click(findButton(root, 'Clear search and filters'));
    expect(findButton(root, 'View details for Arrival')).not.toBeNull();

    rerender(root, <MoviesModule items={[]} error="Library offline" />);
    expect(root.querySelector('[role="alert"]')?.textContent).toContain('Library offline');
  });

  it('supports device scanning and describes unsupported playback', async () => {
    const onScanDevice = vi.fn(async () => 2);
    const root = render(<MoviesModule items={[]} onScanDevice={onScanDevice} />);
    await act(async () => {
      click(findButton(root, 'Scan device'));
      await Promise.resolve();
    });
    expect(onScanDevice).toHaveBeenCalledOnce();
    expect(findText(root, 'Found 2 device files.')).not.toBeNull();

    rerender(root, <MoviesModule items={[videoItem()]} />);
    click(findButton(root, 'View details for Arrival'));
    expect(findButton(root, 'Playback unavailable')?.hasAttribute('disabled')).toBe(true);
    expect(findText(root, 'Playback is unavailable until a player is connected.')).not.toBeNull();
  });

  it('shows circular series banners and opens every episode of that series in a full sheet', () => {
    const items = [
      videoItem({ id: 'e2', title: 'Second Signal', metadata: { series: 'Night Signals', season: 1, episode: 2, duration: 1800 } }),
      videoItem({ id: 'e1', title: 'First Signal', metadata: { series: 'Night Signals', season: 1, episode: 1, duration: 1860 } }),
      videoItem({ id: 'film', title: 'Arrival', metadata: { year: 2016, duration: 7200, genre: 'Science fiction' } }),
    ];
    const onPlay = vi.fn();
    const root = render(<MoviesModule items={items} onSelect={vi.fn()} onPlay={onPlay} />);

    const rail = findSection(root, 'Series');
    expect(rail).not.toBeNull();
    expect(rail!.querySelectorAll('button[aria-label^="Open series"]').length).toBe(1);
    expect(rail!.querySelector('.rounded-full')).not.toBeNull();

    click(findButton(root, 'Open series Night Signals'));
    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog?.getAttribute('aria-labelledby')).toBe('series-sheet-title');
    expect(dialog?.textContent).toContain('Night Signals');
    expect(dialog?.textContent).toContain('2 episodes');
    expect(dialog?.textContent).toContain('First Signal');
    expect(dialog?.textContent).toContain('Second Signal');
    expect(dialog?.textContent).not.toContain('Arrival');
    expect(dialog?.className).toContain('h-[100dvh]');

    click(findButton(root, 'Play Second Signal from Night Signals'));
    expect(onPlay).toHaveBeenCalledWith(items[0], [items[1], items[0]]);
    click(findButton(root, 'Close series'));
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it('sorts movies by title and exposes retry', () => {
    const root = render(<MoviesModule items={[
      videoItem({ id: 'zulu', title: 'Zulu', createdAt: 30 }),
      videoItem({ id: 'arrival', title: 'Arrival', createdAt: 10 }),
    ]} />);
    changeSelect(root.querySelector('select[aria-label="Sort movies"]'), 'title');
    const cards = [...findSection(root, 'All movies')!.querySelectorAll<HTMLButtonElement>('button[aria-label^="View details for"]')];
    expect(cards.map((card) => card.getAttribute('aria-label'))).toEqual(['View details for Arrival', 'View details for Zulu']);

    cleanup();
    const onRetry = vi.fn();
    const errorRoot = render(<MoviesModule items={[]} error="Oops" onRetry={onRetry} />);
    click(findButton(errorRoot, 'Try again'));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it('shows indexed videos independent of filename format and keeps unsupported playback disabled', () => {
    const item = videoItem({ id: 'mystery', title: 'Untitled clip', mime: 'application/octet-stream' });
    const root = render(<MoviesModule items={[item]} />);
    expect(findButton(root, 'View details for Untitled clip')).not.toBeNull();
    click(findButton(root, 'View details for Untitled clip'));
    expect(findButton(root, 'Playback unavailable')?.disabled).toBe(true);
  });

  it('exposes personal spaces and filters videos by assigned organization', () => {
    const item = videoItem({ organizationIds: ['space-one'] });
    const organizationStore = createMediaOrganizationStore({
      load: vi.fn().mockResolvedValue([]),
      save: vi.fn().mockResolvedValue(undefined),
      remove: vi.fn().mockResolvedValue(undefined),
    });
    organizationStore.setState({
      initialized: true,
      organizations: [
        { id: 'space-one', name: 'Family room', kind: 'space', createdAt: 1 },
        { id: 'collection-one', name: 'Favorites', kind: 'collection', createdAt: 2 },
        { id: 'category-one', name: 'Documentary', kind: 'category', createdAt: 3 },
      ],
    });
    const root = render(<MoviesModule items={[item]} organizationStore={organizationStore} />);

    expect(findButton(root, 'Filter to space Family room')).not.toBeNull();
    expect(findButton(root, 'Filter to collection Favorites')).not.toBeNull();
    expect(findButton(root, 'Filter to category Documentary')).not.toBeNull();
    click(findButton(root, 'Filter to space Family room'));
    expect(findButton(root, 'View details for Arrival')).not.toBeNull();
    click(findButton(root, 'View details for Arrival'));
    expect(document.querySelector<HTMLInputElement>('[role="dialog"] input[type="checkbox"]')?.checked).toBe(true);
  });
});
