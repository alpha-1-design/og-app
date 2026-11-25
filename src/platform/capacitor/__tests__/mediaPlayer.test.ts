import { beforeEach, describe, expect, it, vi } from 'vitest';

interface OpenOptions {
  uri: string;
  title: string;
  queue?: string;
  queueToken?: string;
}
interface ChunkOptions {
  token: string;
  index: number;
  count: number;
  chunk: string;
}

const native = vi.hoisted(() => ({
  open: vi.fn(async (options: OpenOptions) => {
    void options;
    return { uri: '', positionMs: 0, durationMs: 0 };
  }),
  stageQueueChunk: vi.fn(async (options: ChunkOptions) => {
    void options;
  }),
  setQueue: vi.fn(async (options: { queue?: string; queueToken?: string }) => {
    void options;
  }),
}));

vi.mock('@capacitor/core', () => ({
  registerPlugin: () => native,
}));

import { mediaPlayer } from '../mediaPlayer';

const URI = 'content://media/video/media/7';

function queueOf(count: number, artworkChars = 0) {
  return Array.from({ length: count }, (_, index) => ({
    id: `v${index}`,
    uri: `content://media/video/media/${index}`,
    title: `Clip ${index}`,
    mime: 'video/mp4',
    ...(artworkChars ? { artwork: 'a'.repeat(artworkChars) } : {}),
  }));
}

/** The size of the 319-video queue that crashed the app, and then some. */
const LIMIT = 200_000;

beforeEach(() => {
  native.open.mockClear();
  native.stageQueueChunk.mockClear();
  native.setQueue.mockClear();
});

describe('capacitor mediaPlayer queue transfer', () => {
  it('sends a short queue inside the open call, as before', async () => {
    await mediaPlayer.open(URI, { title: 'Clip', mime: 'video/mp4', queue: queueOf(12) });

    expect(native.stageQueueChunk).not.toHaveBeenCalled();
    expect(native.open).toHaveBeenCalledTimes(1);
    const options = native.open.mock.calls[0][0];
    expect(options.queueToken).toBeUndefined();
    expect(JSON.parse(options.queue!).map((entry: { id: string }) => entry.id)).toHaveLength(12);
    expect(options.queue!.length).toBeLessThan(LIMIT);
  });

  it('never puts a long queue in one call, however many items it has', async () => {
    const queue = queueOf(320, 5_000);
    const whole = JSON.stringify(queue);
    expect(whole.length).toBeGreaterThan(1_500_000);

    await mediaPlayer.open(URI, { title: 'Clip', mime: 'video/mp4', queue });

    const openOptions = native.open.mock.calls[0][0];
    expect(openOptions.queue).toBeUndefined();
    expect(typeof openOptions.queueToken).toBe('string');
    // The saved-state limit applies to this call, so it has to stay tiny.
    expect(JSON.stringify(openOptions).length).toBeLessThan(500);

    const pieces = native.stageQueueChunk.mock.calls.map(([options]) => options);
    expect(pieces.length).toBeGreaterThan(5);
    expect(pieces.every((piece) => piece.chunk.length <= LIMIT)).toBe(true);
    expect(pieces.map((piece) => piece.index)).toEqual(pieces.map((_, index) => index));
    expect(pieces.every((piece) => piece.count === pieces.length && piece.token === openOptions.queueToken)).toBe(true);
    expect(pieces.map((piece) => piece.chunk).join('')).toBe(whole);
  });

  it('keeps a single oversized entry to its own piece', async () => {
    const queue = queueOf(3, 260_000);
    await mediaPlayer.open(URI, { title: 'Clip', mime: 'video/mp4', queue });

    const chunks = native.stageQueueChunk.mock.calls.map(([options]) => options.chunk);
    expect(chunks).toHaveLength(3);
    expect(chunks[0].startsWith('[')).toBe(true);
    expect(chunks[2].endsWith(']')).toBe(true);
    expect(chunks.join('')).toBe(JSON.stringify(queue));
  });

  it('sends long queue updates the same way, and short ones inline', async () => {
    await mediaPlayer.setQueue(queueOf(4));
    expect(native.stageQueueChunk).not.toHaveBeenCalled();
    expect(JSON.parse(native.setQueue.mock.calls[0][0].queue!)).toHaveLength(4);

    const long = queueOf(400, 1_200);
    await mediaPlayer.setQueue(long);
    const options = native.setQueue.mock.calls[1][0];
    expect(options.queue).toBeUndefined();
    expect(native.stageQueueChunk.mock.calls.map(([piece]) => piece.chunk).join('')).toBe(JSON.stringify(long));
  });

  it('falls back to a single-item queue and still rejects unreadable URIs', async () => {
    await mediaPlayer.open(URI, { title: 'Only one', mime: 'video/mp4' });
    expect(JSON.parse(native.open.mock.calls[0][0].queue!)).toEqual([
      { id: URI, uri: URI, title: 'Only one', mime: 'video/mp4' },
    ]);

    await expect(mediaPlayer.open('file:///tmp/a.mp4')).rejects.toThrow('content://');
    expect(native.open).toHaveBeenCalledTimes(1);
  });
});
