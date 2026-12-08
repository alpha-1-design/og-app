import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearPlayerSnapshot,
  parsePlayerSnapshot,
  readPlayerSnapshot,
  writePlayerSnapshot,
} from '../playerSession';

const entry = { id: 't1', title: 'Clocks', artist: 'Coldplay', mime: 'audio/mpeg', uri: 'content://media/audio/1' };

describe('player session', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('round-trips the current track, queue and position', () => {
    writePlayerSnapshot({
      current: entry,
      queue: [entry, { ...entry, id: 't2', uri: 'content://media/audio/2' }],
      positionMs: 42_500,
      speed: 1.25,
      shuffle: true,
      repeat: 'all',
    });
    const restored = readPlayerSnapshot();
    expect(restored?.current.id).toBe('t1');
    expect(restored?.queue).toHaveLength(2);
    expect(restored?.positionMs).toBe(42_500);
    expect(restored?.shuffle).toBe(true);
    expect(restored?.repeat).toBe('all');
  });

  it('keeps the current track in the queue even if the stored queue lost it', () => {
    expect(parsePlayerSnapshot(JSON.stringify({
      version: 1,
      current: entry,
      queue: [{ ...entry, id: 'other' }],
      positionMs: 10,
      speed: 1,
      shuffle: false,
      repeat: 'off',
    }))?.queue.map((queued) => queued.id)).toEqual(['t1', 'other']);
  });

  it('rejects junk and older entry shapes', () => {
    expect(parsePlayerSnapshot(null)).toBeNull();
    expect(parsePlayerSnapshot('not json')).toBeNull();
    expect(parsePlayerSnapshot(JSON.stringify({ version: 2, current: entry }))).toBeNull();
    expect(parsePlayerSnapshot(JSON.stringify({ version: 1, current: { id: 'x' } }))).toBeNull();
  });

  it('clamps impossible positions and speeds', () => {
    const restored = parsePlayerSnapshot(JSON.stringify({
      version: 1,
      current: entry,
      queue: [],
      positionMs: -50,
      speed: 99,
      shuffle: 'yes',
      repeat: 'sometimes',
    }));
    expect(restored?.positionMs).toBe(0);
    expect(restored?.speed).toBe(4);
    expect(restored?.shuffle).toBe(false);
    expect(restored?.repeat).toBe('off');
  });

  it('clears the saved session', () => {
    writePlayerSnapshot({ current: entry, queue: [entry], positionMs: 1, speed: 1, shuffle: false, repeat: 'off' });
    clearPlayerSnapshot();
    expect(readPlayerSnapshot()).toBeNull();
  });
});
