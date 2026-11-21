import { beforeEach, describe, expect, it, vi } from 'vitest';
import { entryFrom, usePlayerStore, type PlayerEntry } from '../usePlayerStore';

const { controls, nativeNext, libraryItems, upsertItem } = vi.hoisted(() => ({
  controls: { kind: 'web' as 'web' | 'capacitor' },
  nativeNext: vi.fn(async () => undefined),
  libraryItems: { current: [] as Array<{ id: string; metadata: Record<string, unknown> }> },
  upsertItem: vi.fn(async (item: { id: string; metadata: Record<string, unknown> }) => {
    void item;
    return undefined;
  }),
}));
vi.mock('../useLibraryStore', () => ({
  useLibraryStore: {
    getState: () => ({ items: libraryItems.current, upsertItem }),
  },
}));
vi.mock('../../platform/capacitor/mediaPlayer', () => ({
  mediaPlayer: {
    open: vi.fn(async () => undefined),
    setQueue: vi.fn(async () => undefined),
    setShuffle: vi.fn(async () => undefined),
    setRepeat: vi.fn(async () => undefined),
    skipTo: vi.fn(async () => undefined),
    next: nativeNext,
    previous: vi.fn(async () => undefined),
    toggle: vi.fn(async () => undefined),
    play: vi.fn(async () => undefined),
    pause: vi.fn(async () => undefined),
    seekTo: vi.fn(async () => undefined),
    setSpeed: vi.fn(async () => undefined),
    addListener: vi.fn(async () => ({ remove: vi.fn() })),
  },
}));
vi.mock('../../platform/runtime', () => ({ getPlatform: () => controls }));
vi.mock('../../platform/web/mediaPlayer', () => ({
  webMediaPlayer: {
    open: vi.fn(async () => undefined),
    toggle: vi.fn(async () => undefined),
    play: vi.fn(async () => undefined),
    pause: vi.fn(),
    seekTo: vi.fn(),
    setSpeed: vi.fn(),
    addListener: vi.fn(),
  },
}));

const entries: PlayerEntry[] = ['a', 'b', 'c'].map((id) => ({
  id,
  title: `Track ${id}`,
  artist: 'Artist',
  mime: 'audio/mpeg',
  uri: `/music/${id}.mp3`,
}));

beforeEach(() => {
  controls.kind = 'web';
  upsertItem.mockClear();
  libraryItems.current = [];
  usePlayerStore.setState({
    current: entries[0],
    queue: entries,
    isPlaying: true,
    positionMs: 0,
    durationMs: 180_000,
    repeat: 'off',
    shuffle: false,
    sleepAt: null,
    expanded: false,
  });
});

describe('usePlayerStore queue navigation', () => {
  it('keeps the whole queue when advancing to the next track', () => {
    usePlayerStore.getState().next();
    const state = usePlayerStore.getState();
    expect(state.current?.id).toBe('b');
    expect(state.queue.map((entry) => entry.id)).toEqual(['a', 'b', 'c']);
  });

  it('does not resurrect the mini player from a late pause event after close', () => {
    usePlayerStore.getState().close();
    expect(usePlayerStore.getState().current).toBeNull();

    usePlayerStore.getState().syncState('paused', entries[0].uri);
    expect(usePlayerStore.getState().current).toBeNull();
  });

  it('still adopts a track when an external player starts playing', () => {
    usePlayerStore.setState({ current: null });
    usePlayerStore.getState().syncState('playing', entries[1].uri);
    expect(usePlayerStore.getState().current?.id).toBe('b');
  });

  it('backfills a missing track duration from playback, in seconds', async () => {
    usePlayerStore.setState({ current: { ...entries[0], id: 'backfill-a' } });
    libraryItems.current = [{ id: 'backfill-a', metadata: {} }];

    usePlayerStore.getState().syncPosition(1_000, 201_500, true);
    await vi.waitFor(() => expect(upsertItem).toHaveBeenCalledTimes(1));
    const saved = upsertItem.mock.calls[0]?.[0];
    expect(saved.metadata.duration).toBe(202);
  });

  it('does not overwrite a duration the library already knows', async () => {
    libraryItems.current = [{ id: 'known-duration-a', metadata: { duration: 30 } }];
    usePlayerStore.setState({ current: { ...entries[0], id: 'known-duration-a' } });

    usePlayerStore.getState().syncPosition(1_000, 201_500, true);
    await Promise.resolve();
    expect(upsertItem).not.toHaveBeenCalled();
  });

  it('keeps the whole queue when going back to the previous track', async () => {
    usePlayerStore.setState({ current: entries[2], positionMs: 0 });
    usePlayerStore.getState().previous();
    await new Promise((resolve) => setTimeout(resolve, 0));
    const state = usePlayerStore.getState();
    expect(state.current?.id).toBe('b');
    expect(state.queue).toHaveLength(3);
  });

  it('keeps the whole queue when advancing from the final native queue item', async () => {
    controls.kind = 'capacitor';
    nativeNext.mockClear();
    const nativeEntries = entries.map((entry) => ({ ...entry, uri: `content://media/${entry.id}` }));
    usePlayerStore.setState({ current: nativeEntries[2], queue: nativeEntries, isPlaying: true });

    expect(controls.kind).toBe('capacitor');
    expect(usePlayerStore.getState().current?.uri).toBe('content://media/c');
    usePlayerStore.getState().next();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(nativeNext).toHaveBeenCalledOnce();
    expect(usePlayerStore.getState().current?.id).toBe('c');
    expect(usePlayerStore.getState().queue).toHaveLength(3);
  });

  it('keeps shuffle and repeat choices in store state', () => {
    usePlayerStore.getState().toggleShuffle();
    usePlayerStore.getState().setRepeat('all');
    expect(usePlayerStore.getState().shuffle).toBe(true);
    expect(usePlayerStore.getState().repeat).toBe('all');
  });
});

describe('entryFrom', () => {
  it('carries scanner artwork into the player entry for the notification', () => {
    const entry = entryFrom({
      id: 'art',
      kind: 'audio',
      title: 'Song',
      mime: 'audio/mpeg',
      size: 1,
      blobKey: null,
      sourcePath: 'content://media/audio/9',
      sourceDevice: 'local',
      createdAt: 0,
      modifiedAt: 0,
      tags: [],
      collections: [],
      flags: { pinned: false, hidden: false, vault: false },
      metadata: { artwork: 'data:image/jpeg;base64,QUJD' },
    });
    expect(entry.artwork).toBe('data:image/jpeg;base64,QUJD');
    expect(entry.uri).toBe('content://media/audio/9');
  });
});
