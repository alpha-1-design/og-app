import type { WebPlaybackPosition, WebPlaybackState } from '../platform/web/mediaPlayer';

import { create } from 'zustand';
import type { OgItem } from '../types/OgItem';
import { getPlatform } from '../platform/runtime';
import { useLibraryStore } from './useLibraryStore';
import { mediaPlayer } from '../platform/capacitor/mediaPlayer';
import { clearPlayerSnapshot, readPlayerSnapshot, writePlayerSnapshot } from '../services/playerSession';

export interface PlayerEntry {
  id: string;
  title: string;
  artist: string;
  mime: string;
  uri: string;
  /** Data URL from the scanner's embedded-artwork pass; drives the media notification. */
  artwork?: string;
}

export type RepeatMode = 'off' | 'all' | 'one';

interface PlayerState {
  current: PlayerEntry | null;
  queue: PlayerEntry[];
  isPlaying: boolean;
  positionMs: number;
  durationMs: number;
  speed: number;
  shuffle: boolean;
  repeat: RepeatMode;
  sleepAt: number | null;
  expanded: boolean;
  /** True when the app restored a previous session but the engine is not open yet. */
  restored: boolean;
  play: (entry: PlayerEntry, queue?: PlayerEntry[], startPositionMs?: number) => void;
  toggle: () => void;
  next: () => void;
  previous: () => void;
  seekTo: (positionMs: number) => void;
  cycleSpeed: () => void;
  setRepeat: (mode: RepeatMode) => void;
  toggleShuffle: () => void;
  setSleep: (minutes: number | null) => void;
  /** Sleep when the current track ends, or clear with null. */
  setSleepUntil: (at: number | null) => void;
  /** Hands the fade schedule to the engine (native timer survives backgrounding). */
  armSleepFade: (delayMs: number) => void;
  enqueue: (entry: PlayerEntry, position: 'next' | 'later') => void;
  removeFromQueue: (id: string) => void;
  moveInQueue: (id: string, direction: -1 | 1) => void;
  moveToQueuePosition: (id: string, targetId: string) => void;
  setExpanded: (open: boolean) => void;
  close: () => void;
  syncPosition: (positionMs: number, durationMs: number, isPlaying: boolean) => void;
  syncState: (state: 'playing' | 'paused' | 'ended', uri?: string, action?: 'next' | 'previous' | 'shuffle-on' | 'shuffle-off' | 'repeat-off' | 'repeat-one' | 'repeat-all') => void;
}

export function entryFrom(item: OgItem): PlayerEntry {
  return {
    id: item.id,
    title: item.title || 'Untitled',
    artist: String(item.metadata.artist ?? item.metadata.artists ?? ''),
    mime: item.mime,
    uri: item.sourcePath ?? '',
    ...(typeof item.metadata.artwork === 'string' ? { artwork: item.metadata.artwork } : {}),
  };
}

/**
 * The player learns a track's real length from the engine; persist it once so
 * library lists never show 0:00 for files the scanner could not measure.
 */
const backfilledDurations = new Set<string>();

function backfillTrackDuration(durationMs: number): void {
  const current = usePlayerStore.getState().current;
  const id = current?.id;
  if (!id || !Number.isFinite(durationMs) || durationMs <= 0) return;
  if (backfilledDurations.has(id)) return;
  backfilledDurations.add(id);
  const store = useLibraryStore.getState();
  const item = store.items.find((entry) => entry.id === id);
  if (!item || typeof item.metadata.duration === 'number') return;
  const seconds = Math.round(durationMs / 1000);
  if (seconds <= 0) return;
  void store
    .upsertItem({ ...item, metadata: { ...item.metadata, duration: seconds } })
    .catch(() => undefined);
}

const SPEEDS = [1, 1.25, 1.5, 2, 0.75];

/** What was playing when the app was last closed, if anything. */
const restoredSession = readPlayerSnapshot();

type Controls = {
  open: (uri: string, options: {
    title?: string;
    artist?: string;
    mime?: string;
    startPositionMs?: number;
    queue?: PlayerEntry[];
    shuffle?: boolean;
    repeat?: RepeatMode;
    speed?: number;
  }) => Promise<unknown>;
  setShuffle: (enabled: boolean) => Promise<unknown>;
  setRepeat: (mode: RepeatMode) => Promise<unknown>;
  skipTo: (index: number) => Promise<unknown>;
  setQueue: (queue: PlayerEntry[]) => Promise<unknown>;
  next: () => Promise<unknown>;
  previous: () => Promise<unknown>;
  toggle: () => Promise<unknown>;
  play: () => Promise<unknown>;
  pause: () => Promise<unknown>;
  seekTo: (positionMs: number) => Promise<unknown>;
  setSpeed: (speed: number) => Promise<unknown>;
  setSleepTimer: (delayMs: number) => Promise<unknown>;
};

let controlsPromise: Promise<Controls> | null = null;
let controlsPlatform: ReturnType<typeof getPlatform>['kind'] | null = null;
let pendingNativeShuffle: boolean | null = null;
let pendingNativeRepeat: RepeatMode | null = null;

function loadControls(): Promise<Controls> {
  const platform = getPlatform().kind;
  if (!controlsPromise || controlsPlatform !== platform) {
    controlsPlatform = platform;
    controlsPromise = platform === 'capacitor'
      ? Promise.resolve({
          open: (uri, options) => mediaPlayer.open(uri, options),
          setQueue: (queue) => mediaPlayer.setQueue(queue),
          setShuffle: (enabled) => mediaPlayer.setShuffle(enabled),
          setRepeat: (mode) => mediaPlayer.setRepeat(mode),
          skipTo: (index) => mediaPlayer.skipTo(index),
          next: () => mediaPlayer.next(),
          previous: () => mediaPlayer.previous(),
          toggle: () => mediaPlayer.toggle(),
          play: () => mediaPlayer.play(),
          pause: () => mediaPlayer.pause(),
          seekTo: (positionMs) => mediaPlayer.seekTo(positionMs),
          setSpeed: (speed) => mediaPlayer.setSpeed(speed),
          setSleepTimer: (delayMs) => mediaPlayer.setSleepFade(delayMs),
        })
      : import('../platform/web/mediaPlayer').then(({ webMediaPlayer }) => ({
          open: (uri, options) => webMediaPlayer.open(uri, options),
          setShuffle: async () => undefined,
          setRepeat: async () => undefined,
          skipTo: async () => undefined,
          setQueue: async () => undefined,
          next: async () => undefined,
          previous: async () => undefined,
          toggle: () => webMediaPlayer.toggle(),
          play: () => webMediaPlayer.play(),
          pause: () => Promise.resolve(webMediaPlayer.pause()),
          seekTo: (positionMs) => Promise.resolve(webMediaPlayer.seekTo(positionMs)),
          setSpeed: (speed) => Promise.resolve(webMediaPlayer.setSpeed(speed)),
          setSleepTimer: (delayMs) => import('../platform/web/mediaPlayer').then(({ setWebSleepFade }) => {
            setWebSleepFade(delayMs);
          }),
        }));
  }
  return controlsPromise;
}

/** Warms the chosen adapter before the first tap so autoplay stays in the gesture. */
export function preloadPlaybackControls(): void {
  void loadControls().catch(() => undefined);
}

let listenersWired = false;

/** Wires position/state events exactly once, matching uri back to entries. */
export async function attachPlaybackListeners(): Promise<void> {
  if (listenersWired) return;
  listenersWired = true;
  if (getPlatform().kind === 'capacitor') {
    await mediaPlayer.addListener('position', (event) => {
      usePlayerStore.getState().syncPosition(event.positionMs, event.durationMs, event.isPlaying);
    });
    await mediaPlayer.addListener('state', (event) => {
      if (event.action) usePlayerStore.getState().syncState('playing', undefined, event.action);
      else if (event.state) usePlayerStore.getState().syncState(event.state, event.uri);
    });
    return;
  }

  const { webMediaPlayer } = await import('../platform/web/mediaPlayer');
  webMediaPlayer.addListener('position', (event: WebPlaybackPosition) => {
    usePlayerStore.getState().syncPosition(event.positionMs, event.durationMs, event.isPlaying);
  });
  webMediaPlayer.addListener('state', (event: WebPlaybackState) => {
    usePlayerStore.getState().syncState(event.state, event.uri);
  });
}

export const usePlayerStore = create<PlayerState>()((set, get) => {
  const controls = (): Promise<Controls> => loadControls();

  const pickNextIndex = (): number => {
    const { queue, current, shuffle, repeat } = get();
    if (!current || queue.length === 0) return -1;
    const currentIndex = queue.findIndex((entry) => entry.id === current.id);
    if (shuffle && queue.length > 1 && getPlatform().kind !== 'capacitor') {
      let candidate = currentIndex;
      while (candidate === currentIndex) candidate = Math.floor(Math.random() * queue.length);
      return candidate;
    }
    const nextIndex = currentIndex + 1;
    if (nextIndex < queue.length) return nextIndex;
    return repeat === 'all' ? 0 : -1;
  };

  const syncNativeQueue = () => {
    const queue = get().queue;
    if (getPlatform().kind === 'capacitor' && queue.every((entry) => entry.uri.startsWith('content://'))) {
      void controls().then((api) => api.setQueue(queue)).catch(() => undefined);
    }
  };

  return {
    // A previous session comes back on the mini player, paused at its last
    // position; tapping play re-opens the engine where it left off.
    current: restoredSession?.current ?? null,
    queue: restoredSession?.queue ?? [],
    isPlaying: false,
    positionMs: restoredSession?.positionMs ?? 0,
    durationMs: 0,
    speed: restoredSession?.speed ?? 1,
    shuffle: restoredSession?.shuffle ?? false,
    repeat: restoredSession?.repeat ?? 'off',
    sleepAt: null,
    expanded: false,
    restored: Boolean(restoredSession?.current),

    play: (entry, queue = [entry], startPositionMs = 0) => {
      // A speed left over from an earlier track made new songs run fast while
      // the clock looked normal. Every track starts at 1x again.
      const speed = 1;
      set({ current: entry, queue, positionMs: startPositionMs, durationMs: 0, isPlaying: true, speed, restored: false });
      if (getPlatform().kind === 'capacitor' && queue.some((item) => !item.uri.startsWith('content://'))) {
        void controls().then((api) => api.pause()).catch(() => undefined);
        set({ isPlaying: false });
        return;
      }
      void controls().then(async (api) => {
        const state = get();
        await api.open(entry.uri, {
          title: entry.title,
          artist: entry.artist,
          mime: entry.mime,
          startPositionMs,
          queue: state.queue,
          shuffle: pendingNativeShuffle ?? state.shuffle,
          repeat: pendingNativeRepeat ?? state.repeat,
          speed,
        });
        pendingNativeShuffle = null;
        pendingNativeRepeat = null;
        // open() already carries the speed; the service may still be starting,
        // so never let a slow command turn a started track back into paused.
        void api.setSpeed(speed).catch(() => undefined);
      }).catch(() => set({ isPlaying: false }));
    },

    toggle: () => {
      const { current, queue, positionMs, restored, isPlaying: wasPlaying } = get();
      if (restored && current) {
        // No engine is open after a relaunch: start this track where it stopped.
        get().play(current, queue.length > 0 ? queue : [current], positionMs);
        return;
      }
      set({ isPlaying: !wasPlaying });
      void controls().then((api) => wasPlaying ? api.pause() : api.play()).catch(() => set({ isPlaying: wasPlaying }));
    },

    next: () => {
      const { queue } = get();
      const usesNativeQueue = getPlatform().kind === 'capacitor' && Boolean(get().current?.uri.startsWith('content://')) && queue.every((entry) => entry.uri.startsWith('content://'));
      if (usesNativeQueue) {
        void controls().then((api) => api.next()).catch(() => set({ isPlaying: false }));
        return;
      }
      const index = pickNextIndex();
      if (index === -1) {
        set({ isPlaying: false, positionMs: 0 });
        return;
      }
      get().play(queue[index], queue);
    },

    previous: () => {
      const { queue, current, positionMs } = get();
      if (!current) return;
      if (positionMs > 4000) {
        void get().seekTo(0);
        return;
      }
      const usesNativeQueue = getPlatform().kind === 'capacitor' && current.uri.startsWith('content://') && queue.every((entry) => entry.uri.startsWith('content://'));
      if (usesNativeQueue) {
        const index = queue.findIndex((entry) => entry.id === current.id) - 1;
        if (index < 0 && !get().shuffle) {
          if (get().repeat === 'all') void controls().then((api) => api.previous()).catch(() => set({ isPlaying: false }));
          else {
            set({ positionMs: 0 });
            void controls().then((api) => api.seekTo(0)).catch(() => undefined);
          }
          return;
        }
        void controls().then((api) => api.previous()).catch(() => set({ isPlaying: false }));
        return;
      }
      let index = queue.findIndex((entry) => entry.id === current.id) - 1;
      if (index < 0) index = get().repeat === 'all' ? Math.max(0, queue.length - 1) : 0;
      get().play(queue[index], queue);
    },

    seekTo: (positionMs) => {
      set({ positionMs });
      void controls().then((api) => api.seekTo(positionMs)).catch(() => undefined);
    },

    cycleSpeed: () => {
      const index = SPEEDS.indexOf(get().speed);
      const speed = SPEEDS[(index + 1) % SPEEDS.length];
      set({ speed });
      void controls().then((api) => api.setSpeed(speed)).catch(() => undefined);
    },

    setRepeat: (mode) => {
      set({ repeat: mode });
      if (getPlatform().kind === 'capacitor' && !get().current) pendingNativeRepeat = mode;
      void controls().then((api) => api.setRepeat(mode)).catch(() => undefined);
    },

    toggleShuffle: () => {
      const shuffle = !get().shuffle;
      set({ shuffle });
      if (getPlatform().kind === 'capacitor' && !get().current) pendingNativeShuffle = shuffle;
      void controls().then((api) => api.setShuffle(shuffle)).catch(() => undefined);
    },

    setSleep: (minutes) => {
      const sleepAt = minutes ? Date.now() + minutes * 60_000 : null;
      set({ sleepAt });
      if (!sleepAt) void controls().then((api) => api.setSleepTimer(0)).catch(() => undefined);
    },

    setSleepUntil: (at) => {
      set({ sleepAt: at });
      if (!at) void controls().then((api) => api.setSleepTimer(0)).catch(() => undefined);
    },

    armSleepFade: (delayMs) => {
      void controls().then((api) => api.setSleepTimer(delayMs)).catch(() => undefined);
    },

    enqueue: (entry, position) => {
      set((state) => {
        const queue = state.queue.filter((existing) => existing.id !== entry.id);
        if (position === 'next') {
          const currentIndex = queue.findIndex((existing) => existing.id === state.current?.id);
          queue.splice(currentIndex + 1, 0, entry);
        } else queue.push(entry);
        return { queue };
      });
      syncNativeQueue();
    },

    removeFromQueue: (id) => {
      set((state) => state.current?.id === id ? {} : { queue: state.queue.filter((entry) => entry.id !== id) });
      syncNativeQueue();
    },

    moveInQueue: (id, direction) => {
      set((state) => {
        const index = state.queue.findIndex((entry) => entry.id === id);
        const target = index + direction;
        if (index === -1 || target < 0 || target >= state.queue.length) return {};
        const queue = [...state.queue];
        [queue[index], queue[target]] = [queue[target], queue[index]];
        return { queue };
      });
      syncNativeQueue();
    },

    moveToQueuePosition: (id, targetId) => {
      set((state) => {
        if (id === targetId) return {};
        const from = state.queue.findIndex((entry) => entry.id === id);
        const target = state.queue.findIndex((entry) => entry.id === targetId);
        if (from === -1 || target === -1) return {};
        const queue = [...state.queue];
        const [moved] = queue.splice(from, 1);
        queue.splice(target, 0, moved);
        return { queue };
      });
      syncNativeQueue();
    },

    setExpanded: (open) => set({ expanded: open }),

    close: () => {
      void controls().then((api) => api.pause()).catch(() => undefined);
      clearPlayerSnapshot();
      set({ current: null, queue: [], isPlaying: false, positionMs: 0, durationMs: 0, expanded: false, restored: false });
    },

    syncPosition: (positionMs, durationMs, isPlaying) => {
      // A restored session has no engine yet; nothing to sync until play().
      if (get().restored) return;
      const { sleepAt } = get();
      // Some VBR files declare a duration shorter than the audio they contain.
      // When playback clearly runs past that declared end, grow the total so
      // the timeline never claims a track has finished while it still plays.
      const duration = isPlaying && positionMs > durationMs + 1_500 ? positionMs + 1_000 : durationMs;
      set({ positionMs, durationMs: duration, isPlaying });
      backfillTrackDuration(duration);
      if (sleepAt && Date.now() >= sleepAt) {
        set({ sleepAt: null, isPlaying: false });
        void controls().then((api) => api.pause()).catch(() => undefined);
      }
    },

    syncState: (state, uri, action) => {
      if (action === 'shuffle-on' || action === 'shuffle-off') {
        set({ shuffle: action === 'shuffle-on' });
        return;
      }
      const repeatAction = action?.match(/^repeat-(off|one|all)$/)?.[1] as RepeatMode | undefined;
      if (repeatAction) {
        set({ repeat: repeatAction });
        return;
      }
      // Closing the player pauses the engine asynchronously. That late `pause`
      // event carries the old URI; without this guard it would resurrect the
      // mini player from the queue right after it was dismissed.
      if (!get().current && state !== 'playing') return;
      if (uri && uri !== get().current?.uri) {
        const transitioned = get().queue.find((entry) => entry.uri === uri);
        if (transitioned) set({ current: transitioned, positionMs: 0 });
      }
      if (action === 'next') {
        get().next();
        return;
      }
      if (action === 'previous') {
        get().previous();
        return;
      }
      const { current, repeat } = get();
      if (!current || (uri && uri !== current.uri)) return;
      if (state === 'playing') set({ isPlaying: true });
      else if (state === 'paused') set({ isPlaying: false });
      else if (state === 'ended') {
        if (repeat === 'one') {
          // Web audio stops at the end; rewind and resume or the track stalls
          // with the store still claiming it is playing. Native repeats itself.
          get().seekTo(0);
          void controls().then((api) => api.play()).catch(() => undefined);
        } else get().next();
      }
    },
  };
});

/**
 * Remembers the current track, queue and position so a relaunch does not lose
 * the session. Writes are debounced: position ticks arrive every second, and
 * only the settled value is worth keeping.
 */
let snapshotTimer: ReturnType<typeof setTimeout> | undefined;
usePlayerStore.subscribe((state) => {
  if (state.restored) return;
  if (snapshotTimer) clearTimeout(snapshotTimer);
  snapshotTimer = setTimeout(() => {
    snapshotTimer = undefined;
    if (!state.current) {
      clearPlayerSnapshot();
      return;
    }
    writePlayerSnapshot({
      current: state.current,
      queue: state.queue,
      positionMs: state.positionMs,
      speed: state.speed,
      shuffle: state.shuffle,
      repeat: state.repeat,
    });
  }, 1500);
});
