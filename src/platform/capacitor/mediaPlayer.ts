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
  action?: 'next' | 'previous';
}

export interface MediaPlaybackResult {
  uri: string;
  positionMs: number;
  durationMs: number;
}

export interface MediaTrackInfo {
  type: 'audio' | 'text';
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
  }): Promise<MediaPlaybackResult>;
  toggle(): Promise<void>;
  play(): Promise<void>;
  pause(): Promise<void>;
  seekTo(options: { positionMs: number }): Promise<void>;
  setSpeed(options: { speed: number }): Promise<void>;
  listTracks(): Promise<{ tracks: MediaTrackInfo[] }>;
  selectTrack(options: { type: string; groupId: string; trackIndex: number }): Promise<void>;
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
    options: { title?: string; artist?: string; mime?: string; startPositionMs?: number } = {},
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
      startPositionMs: Math.max(0, options.startPositionMs ?? 0),
      ...(artist ? { artist } : {}),
      ...(mime ? { mime } : {}),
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

  listTracks(): Promise<MediaTrackInfo[]> {
    return nativeMediaPlayer.listTracks().then((result) => result.tracks);
  },

  async selectTrack(type: 'audio' | 'text', groupId: string, trackIndex: number): Promise<void> {
    await nativeMediaPlayer.selectTrack({ type, groupId, trackIndex });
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
