import { beforeEach, describe, expect, it } from 'vitest';
import { usePlayerStore, type PlayerEntry } from '../usePlayerStore';

const entries: PlayerEntry[] = ['a', 'b', 'c'].map((id) => ({
  id,
  title: `Track ${id}`,
  artist: 'Artist',
  mime: 'audio/mpeg',
  uri: `/music/${id}.mp3`,
}));

beforeEach(() => {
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

  it('keeps the whole queue when going back to the previous track', () => {
    usePlayerStore.setState({ current: entries[2], positionMs: 0 });
    usePlayerStore.getState().previous();
    const state = usePlayerStore.getState();
    expect(state.current?.id).toBe('b');
    expect(state.queue).toHaveLength(3);
  });
});
