import { beforeEach, describe, expect, it, vi } from 'vitest';

const { nativeOpen, nativeAddListener, nativeToggle, nativeSeekTo, nativeSetSpeed } = vi.hoisted(() => ({
  nativeOpen: vi.fn(),
  nativeAddListener: vi.fn(),
  nativeToggle: vi.fn(),
  nativeSeekTo: vi.fn(),
  nativeSetSpeed: vi.fn(),
}));

vi.mock('@capacitor/core', () => ({
  registerPlugin: () => ({
    open: nativeOpen,
    toggle: nativeToggle,
    play: vi.fn(),
    pause: vi.fn(),
    seekTo: nativeSeekTo,
    setSpeed: nativeSetSpeed,
    listTracks: vi.fn(async () => ({ tracks: [{ type: 'text', groupId: 'g1', label: 'text · en', selected: false, trackIndex: 0 }] })),
    selectTrack: vi.fn(async () => undefined),
    addListener: nativeAddListener,
  }),
}));

import { mediaPlayer, type MediaTrackInfo } from './mediaPlayer';

describe('mediaPlayer', () => {
  beforeEach(() => {
    nativeOpen.mockReset();
    nativeAddListener.mockReset();
    nativeToggle.mockReset();
    nativeSeekTo.mockReset();
    nativeSetSpeed.mockReset();
  });

  it('passes a library content URI to the native player', async () => {
    const result = { uri: 'content://media/external/video/42', positionMs: 0, durationMs: 1000 };
    nativeOpen.mockResolvedValue(result);

    await expect(mediaPlayer.open(result.uri)).resolves.toEqual(result);
    expect(nativeOpen).toHaveBeenCalledWith({ uri: result.uri, title: 'Now playing', startPositionMs: 0 });
  });

  it('passes the media title and resume position to the native player', async () => {
    nativeOpen.mockResolvedValue({ uri: 'content://media/external/video/42', positionMs: 5000, durationMs: 10000 });

    await mediaPlayer.open('content://media/external/video/42', { title: 'Arrival', startPositionMs: 5000 });

    expect(nativeOpen).toHaveBeenCalledWith({
      uri: 'content://media/external/video/42',
      title: 'Arrival',
      startPositionMs: 5000,
    });
  });

  it('forwards artist and mime type so the native screen can label the session', async () => {
    nativeOpen.mockResolvedValue({ uri: 'content://media/external/audio/7', positionMs: 0, durationMs: 1000 });

    await mediaPlayer.open('content://media/external/audio/7', {
      title: 'Blue in Green',
      artist: 'Miles Davis',
      mime: 'audio/mpeg',
    });

    expect(nativeOpen).toHaveBeenCalledWith({
      uri: 'content://media/external/audio/7',
      title: 'Blue in Green',
      artist: 'Miles Davis',
      mime: 'audio/mpeg',
      startPositionMs: 0,
    });
  });

  it('rejects non-content URIs before invoking the native player', async () => {
    await expect(mediaPlayer.open('/storage/emulated/0/movie.mp4')).rejects.toThrow(
      'Android playback requires a readable content:// media URI.',
    );
    expect(nativeOpen).not.toHaveBeenCalled();
  });

  it('forwards playback position listener registration', async () => {
    const handle = { remove: vi.fn() };
    const listener = vi.fn();
    nativeAddListener.mockResolvedValue(handle);

    await expect(mediaPlayer.addListener('position', listener)).resolves.toBe(handle);
    expect(nativeAddListener).toHaveBeenCalledWith('position', expect.any(Function));
    const [, handler] = nativeAddListener.mock.calls[0] as unknown as [string, (event: unknown) => void];
    handler({ uri: 'content://x', positionMs: 5, durationMs: 10, isPlaying: true });
    expect(listener).toHaveBeenCalledWith(expect.objectContaining({ positionMs: 5 }));
  });

  it('registers a state listener for ended/paused events', async () => {
    const handle = { remove: vi.fn() };
    nativeAddListener.mockResolvedValue(handle);
    const listener = vi.fn();

    await mediaPlayer.addListener('state', listener);
    expect(nativeAddListener).toHaveBeenCalledWith('state', expect.any(Function));
    const [, handler] = nativeAddListener.mock.calls[0] as unknown as [string, (event: unknown) => void];
    handler({ uri: 'content://x', state: 'ended' });
    expect(listener).toHaveBeenCalledWith(expect.objectContaining({ state: 'ended' }));
  });

  it('clamps seek positions and playback speed before hitting native', async () => {
    nativeSeekTo.mockResolvedValue(undefined);
    nativeSetSpeed.mockResolvedValue(undefined);

    await mediaPlayer.seekTo(-50);
    await mediaPlayer.setSpeed(99);

    expect(nativeSeekTo).toHaveBeenCalledWith({ positionMs: 0 });
    expect(nativeSetSpeed).toHaveBeenCalledWith({ speed: 4 });
  });

  it('rejects non-finite speeds without invoking native', async () => {
    await expect(mediaPlayer.setSpeed(Number.NaN)).rejects.toThrow('Playback speed must be a number.');
    expect(nativeSetSpeed).not.toHaveBeenCalled();
  });

  it('toggles playback through the control surface', async () => {
    nativeToggle.mockResolvedValue(undefined);
    await expect(mediaPlayer.toggle()).resolves.toBeUndefined();
    expect(nativeToggle).toHaveBeenCalledTimes(1);
  });

  it('lists available audio/text tracks', async () => {
    const tracks: MediaTrackInfo[] = await mediaPlayer.listTracks();
    expect(tracks).toEqual([{ type: 'text', groupId: 'g1', label: 'text · en', selected: false, trackIndex: 0 }]);
  });
});
