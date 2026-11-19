import { beforeEach, describe, expect, it, vi } from 'vitest';
import { usePlayerStore, type PlayerEntry } from '../usePlayerStore';

const { controls, nativeNext } = vi.hoisted(() => ({ controls: { kind: 'web' as 'web' | 'capacitor' }, nativeNext: vi.fn(async () => undefined) }));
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
