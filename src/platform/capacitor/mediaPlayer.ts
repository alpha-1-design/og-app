import { registerPlugin } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';

export interface MediaPlaybackPosition {
  uri: string;
  positionMs: number;
  durationMs: number;
  isPlaying: boolean;
}

export interface MediaPlaybackState {
  uri?: string;
  state?: 'playing' | 'paused' | 'ended';
  /** Transport actions forwarded from the lock screen / Bluetooth controls. */
  action?: 'next' | 'previous' | 'shuffle-on' | 'shuffle-off' | 'repeat-off' | 'repeat-one' | 'repeat-all';
}

export interface MediaPlaybackResult {
  uri: string;
  positionMs: number;
  durationMs: number;
}

export interface MediaTrackInfo {
  type: 'audio' | 'text' | 'video';
  groupId: string;
  label: string;
  selected: boolean;
  trackIndex: number;
}

interface NativeMediaPlayerPlugin {
  open(options: {
    uri: string;
    title: string;
    artist?: string;
    mime?: string;
    startPositionMs: number;
    queue?: string;
    shuffle?: boolean;
    repeat?: 'off' | 'all' | 'one';
    speed?: number;
    /** Audio stays in the React player; video opens the native screen. */
    mode?: 'audio' | 'video';
  }): Promise<MediaPlaybackResult>;
  toggle(): Promise<void>;
  play(): Promise<void>;
  pause(): Promise<void>;
  seekTo(options: { positionMs: number }): Promise<void>;
  setSpeed(options: { speed: number }): Promise<void>;
  setShuffle(options: { enabled: boolean }): Promise<void>;
  setRepeat(options: { mode: 'off' | 'all' | 'one' }): Promise<void>;
  skipTo(options: { index: number }): Promise<void>;
  next(): Promise<void>;
  previous(): Promise<void>;
  setQueue(options: { queue: string }): Promise<void>;
  readEmbeddedLyrics(options: { uri: string }): Promise<{ text: string }>;
  listTracks(): Promise<{ tracks: MediaTrackInfo[] }>;
  selectTrack(options: { type: string; groupId: string; trackIndex: number }): Promise<void>;
  clearTrackOverride(options: { type: string }): Promise<void>;
  addListener(
    eventName: 'position' | 'state',
    listener: (event: MediaPlaybackPosition | MediaPlaybackState) => void,
  ): Promise<PluginListenerHandle>;
}

const nativeMediaPlayer = registerPlugin<NativeMediaPlayerPlugin>('NativeMediaPlayer');

/** Only these items are stateful; open() validates its URI itself. */
function requireContentUri(uri: string): void {
  try {
    const parsed = new URL(uri);
    if (parsed.protocol !== 'content:' || !parsed.host) throw new Error();
  } catch {
    throw new Error('Android playback requires a readable content:// media URI.');
  }
}

export const mediaPlayer = {
  open(
    uri: string,
    options: {
      title?: string;
      artist?: string;
      mime?: string;
      startPositionMs?: number;
      queue?: Array<{ id: string; uri: string; title: string; artist?: string; mime?: string; artwork?: string }>;
      shuffle?: boolean;
      repeat?: 'off' | 'all' | 'one';
      speed?: number;
    } = {},
  ): Promise<MediaPlaybackResult> {
    try {
      requireContentUri(uri);
    } catch (error) {
      return Promise.reject(error);
    }

    const artist = options.artist?.trim();
    const mime = options.mime?.trim();
    return nativeMediaPlayer.open({
      uri,
      title: options.title?.trim() || 'Now playing',
      mode: mime?.toLowerCase().startsWith('audio/') ? 'audio' : 'video',
      startPositionMs: Math.max(0, options.startPositionMs ?? 0),
      ...(artist ? { artist } : {}),
      ...(mime ? { mime } : {}),
      queue: JSON.stringify(
        (options.queue?.length ? options.queue : [{ id: uri, uri, title: options.title?.trim() || 'Now playing', artist, mime }]).map(
          ({ id, uri: itemUri, title, artist: itemArtist, mime: itemMime, artwork: itemArtwork }) => ({
            id,
            uri: itemUri,
            title,
            ...(itemArtist ? { artist: itemArtist } : {}),
            ...(itemMime ? { mime: itemMime } : {}),
            ...(itemArtwork ? { artwork: itemArtwork } : {}),
          }),
        ),
      ),
      shuffle: options.shuffle ?? false,
      repeat: options.repeat ?? 'off',
      speed: options.speed ?? 1,
    });
  },

  toggle(): Promise<void> {
    return nativeMediaPlayer.toggle();
  },

  play(): Promise<void> {
    return nativeMediaPlayer.play();
  },

  pause(): Promise<void> {
    return nativeMediaPlayer.pause();
  },

  seekTo(positionMs: number): Promise<void> {
    return nativeMediaPlayer.seekTo({ positionMs: Math.max(0, positionMs) });
  },

  setSpeed(speed: number): Promise<void> {
    if (!Number.isFinite(speed)) return Promise.reject(new Error('Playback speed must be a number.'));
    return nativeMediaPlayer.setSpeed({ speed: Math.min(4, Math.max(0.25, speed)) });
  },

  setShuffle(enabled: boolean): Promise<void> {
    return nativeMediaPlayer.setShuffle({ enabled });
  },

  setRepeat(mode: 'off' | 'all' | 'one'): Promise<void> {
    return nativeMediaPlayer.setRepeat({ mode });
  },

  skipTo(index: number): Promise<void> {
    if (!Number.isInteger(index) || index < 0) return Promise.reject(new Error('Queue index must be a non-negative integer.'));
    return nativeMediaPlayer.skipTo({ index });
  },

  next(): Promise<void> {
    return nativeMediaPlayer.next();
  },

  previous(): Promise<void> {
    return nativeMediaPlayer.previous();
  },

  setQueue(queue: Array<{ id: string; uri: string; title: string; artist?: string; mime?: string; artwork?: string }>): Promise<void> {
    const serialized = JSON.stringify(queue.map(({ id, uri, title, artist, mime, artwork }) => ({ id, uri, title, ...(artist ? { artist } : {}), ...(mime ? { mime } : {}), ...(artwork ? { artwork } : {}) })));
    return nativeMediaPlayer.setQueue({ queue: serialized });
  },

  /** Tag-embedded lyrics (ID3 USLT/SYLT, FLAC comments, MP4 ©lyr); null when none. */
  async readEmbeddedLyrics(uri: string): Promise<string | null> {
    try {
      const result = await nativeMediaPlayer.readEmbeddedLyrics({ uri });
      return result.text && result.text.trim() ? result.text : null;
    } catch {
      return null;
    }
  },

  listTracks(): Promise<MediaTrackInfo[]> {
    return nativeMediaPlayer.listTracks().then((result) => result.tracks);
  },

  async selectTrack(type: 'audio' | 'text' | 'video', groupId: string, trackIndex: number): Promise<void> {
    await nativeMediaPlayer.selectTrack({ type, groupId, trackIndex });
  },

  async clearTrackOverride(type: 'audio' | 'text' | 'video'): Promise<void> {
    await nativeMediaPlayer.clearTrackOverride({ type });
  },

  addListener(
    eventName: 'position' | 'state',
    listener: (event: MediaPlaybackPosition & MediaPlaybackState) => void,
  ): Promise<PluginListenerHandle> {
    const handler = (event: MediaPlaybackPosition | MediaPlaybackState) =>
      listener(event as MediaPlaybackPosition & MediaPlaybackState);
    return nativeMediaPlayer.addListener(eventName, handler);
  },
};
