import { registerPlugin } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';
import { beginTrustedAbsence } from '../../services/auth/autoLock';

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

interface QueueEntry {
  id: string;
  uri: string;
  title: string;
  artist?: string;
  mime?: string;
  artwork?: string;
}

interface StagedQueue {
  /** Small queues travel in the call itself. */
  queue?: string;
  /** Large ones are handed over in pieces first and referenced by this token. */
  queueToken?: string;
}

interface NativeMediaPlayerPlugin {
  open(options: {
    uri: string;
    title: string;
    artist?: string;
    mime?: string;
    startPositionMs: number;
    queue?: string;
    queueToken?: string;
    shuffle?: boolean;
    repeat?: 'off' | 'all' | 'one';
    speed?: number;
    /** Audio stays in the React player; video opens the native screen. */
    mode?: 'audio' | 'video';
  }): Promise<MediaPlaybackResult>;
  /** Delivers one piece of a queue that is too large to send in a single call. */
  stageQueueChunk(options: { token: string; index: number; count: number; chunk: string }): Promise<void>;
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
  setQueue(options: { queue?: string; queueToken?: string }): Promise<void>;
  readEmbeddedLyrics(options: { uri: string }): Promise<{ text: string }>;
  listTracks(): Promise<{ tracks: MediaTrackInfo[] }>;
  setEqualizer(options: {
    enabled: boolean;
    gains: number[];
    bassBoost: number;
    virtualizer: number;
    loudness: number;
    reverb: string;
    output: string;
    headroomDb?: number;
  }): Promise<void>;
  getSpectrum(): Promise<{ levels: number[] }>;
  setSleepFade(options: { delayMs: number }): Promise<void>;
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

/**
 * Capacitor keeps the options of the most recent plugin call in the activity's
 * saved state, and Android kills the app instead of saving more than about
 * 1 MB of it. Opening a video saves state right after "open" (the native screen
 * covers this one), so a whole queue in that call crashed the app. Nothing is
 * ever sent in one piece larger than this, however long the queue is.
 */
const MAX_QUEUE_CALL_CHARS = 200_000;

function serializeEntry({ id, uri, title, artist, mime, artwork }: QueueEntry) {
  return JSON.stringify({
    id,
    uri,
    title,
    ...(artist ? { artist } : {}),
    ...(mime ? { mime } : {}),
    ...(artwork ? { artwork } : {}),
  });
}

function makeQueueToken(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

/** Hands a queue to Android in pieces that each stay far below the saved-state limit. */
async function stageQueue(entries: QueueEntry[]): Promise<StagedQueue> {
  const parts = entries.map(serializeEntry);
  const inline = `[${parts.join(',')}]`;
  if (inline.length <= MAX_QUEUE_CALL_CHARS) return { queue: inline };

  // Each piece is a run of whole entries; Android joins the pieces in order.
  const pieces: string[] = [];
  let current = '';
  for (let index = 0; index < parts.length; index++) {
    const first = index === 0;
    const last = index === parts.length - 1;
    const part = `${first ? '[' : ''}${parts[index]}${last ? ']' : ','}`;
    if (current && current.length + part.length > MAX_QUEUE_CALL_CHARS) {
      pieces.push(current);
      current = '';
    }
    current += part;
  }
  if (current) pieces.push(current);

  const token = makeQueueToken();
  for (let index = 0; index < pieces.length; index++) {
    await nativeMediaPlayer.stageQueueChunk({ token, index, count: pieces.length, chunk: pieces[index] });
  }
  return { queueToken: token };
}

export const mediaPlayer = {
  async open(
    uri: string,
    options: {
      title?: string;
      artist?: string;
      mime?: string;
      startPositionMs?: number;
      queue?: QueueEntry[];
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
    const mode = mime?.toLowerCase().startsWith('audio/') ? 'audio' : 'video';
    const staged = await stageQueue(
      options.queue?.length
        ? options.queue
        : [{ id: uri, uri, title: options.title?.trim() || 'Now playing', artist, mime }],
    );
    // Video opens a separate Android activity that covers the WebView. Without
    // this the return from a film read as "back from another app" and locked
    // the library with a fingerprint prompt (see beginTrustedAbsence).
    const endTrustedAbsence = mode === 'video' ? beginTrustedAbsence() : null;
    try {
      return await nativeMediaPlayer.open({
        uri,
        title: options.title?.trim() || 'Now playing',
        mode,
        startPositionMs: Math.max(0, options.startPositionMs ?? 0),
        ...(artist ? { artist } : {}),
        ...(mime ? { mime } : {}),
        ...staged,
        shuffle: options.shuffle ?? false,
        repeat: options.repeat ?? 'off',
        speed: options.speed ?? 1,
      });
    } finally {
      endTrustedAbsence?.();
    }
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

  async setQueue(queue: QueueEntry[]): Promise<void> {
    return nativeMediaPlayer.setQueue(await stageQueue(queue));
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

  /** Sleep timer: fade the last 15 seconds and pause; 0 cancels. */
  async setSleepFade(delayMs: number): Promise<void> {
    await nativeMediaPlayer.setSleepFade({ delayMs: Math.max(0, Math.round(delayMs)) });
  },

  /** Applies the curve and effects to the running audio session. */
  async setEqualizer(settings: {
    enabled: boolean;
    gains: number[];
    bassBoost: number;
    virtualizer: number;
    loudness: number;
    reverb: string;
    output: string;
    headroomDb?: number;
  }): Promise<void> {
    await nativeMediaPlayer.setEqualizer({
      enabled: settings.enabled === true,
      gains: settings.gains.slice(0, 10).map((gain) => (Number.isFinite(gain) ? gain : 0)),
      bassBoost: Math.max(0, Math.min(100, Math.round(settings.bassBoost || 0))),
      virtualizer: Math.max(0, Math.min(100, Math.round(settings.virtualizer || 0))),
      loudness: Math.max(0, Math.min(100, Math.round(settings.loudness || 0))),
      reverb: settings.reverb || 'off',
      output: settings.output || 'auto',
      headroomDb: Number.isFinite(settings.headroomDb) ? settings.headroomDb : 0,
    });
  },

  /** Live 64-bin output spectrum for the equalizer. */
  async getSpectrum(): Promise<number[]> {
    try {
      const result = await nativeMediaPlayer.getSpectrum();
      return Array.from({ length: 64 }, (_, index) => {
        const value = Number(result.levels?.[index] ?? 0);
        return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
      });
    } catch {
      return Array.from({ length: 64 }, () => 0);
    }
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
