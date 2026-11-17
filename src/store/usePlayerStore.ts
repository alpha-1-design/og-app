import type { WebPlaybackPosition, WebPlaybackState } from '../platform/web/mediaPlayer';

import { create } from 'zustand';
import type { OgItem } from '../types/OgItem';
import { getPlatform } from '../platform/runtime';

export interface PlayerEntry {
  id: string;
  title: string;
  artist: string;
  mime: string;
  uri: string;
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
  play: (entry: PlayerEntry, queue?: PlayerEntry[], startPositionMs?: number) => void;
  toggle: () => void;
  next: () => void;
  previous: () => void;
  seekTo: (positionMs: number) => void;
  cycleSpeed: () => void;
  setRepeat: (mode: RepeatMode) => void;
  toggleShuffle: () => void;
  setSleep: (minutes: number | null) => void;
  enqueue: (entry: PlayerEntry, position: 'next' | 'later') => void;
  removeFromQueue: (id: string) => void;
  moveInQueue: (id: string, direction: -1 | 1) => void;
  moveToQueuePosition: (id: string, targetId: string) => void;
  setExpanded: (open: boolean) => void;
  close: () => void;
  syncPosition: (positionMs: number, durationMs: number, isPlaying: boolean) => void;
  syncState: (state: 'playing' | 'paused' | 'ended', uri?: string, action?: 'next' | 'previous') => void;
}

export function entryFrom(item: OgItem): PlayerEntry {
  return {
    id: item.id,
    title: item.title || 'Untitled',
    artist: String(item.metadata.artist ?? item.metadata.artists ?? ''),
    mime: item.mime,
    uri: item.sourcePath ?? '',
  };
}

const SPEEDS = [1, 1.25, 1.5, 2, 0.75];

type Controls = {
  open: (
    uri: string,
    options: { title?: string; artist?: string; mime?: string; startPositionMs?: number },
  ) => Promise<unknown>;
  toggle: () => Promise<unknown>;
  play: () => Promise<unknown>;
  pause: () => Promise<unknown>;
  seekTo: (positionMs: number) => Promise<unknown>;
  setSpeed: (speed: number) => Promise<unknown>;
};

let controlsPromise: Promise<Controls> | null = null;

function loadControls(): Promise<Controls> {
  if (!controlsPromise) {
    controlsPromise = getPlatform().kind === 'capacitor'
      ? import('../platform/capacitor/mediaPlayer').then(({ mediaPlayer }) => ({
          open: (uri, options) => mediaPlayer.open(uri, options),
          toggle: () => mediaPlayer.toggle(),
          play: () => mediaPlayer.play(),
          pause: () => mediaPlayer.pause(),
          seekTo: (positionMs) => mediaPlayer.seekTo(positionMs),
          setSpeed: (speed) => mediaPlayer.setSpeed(speed),
        }))
      : import('../platform/web/mediaPlayer').then(({ webMediaPlayer }) => ({
          open: (uri, options) => webMediaPlayer.open(uri, options),
          toggle: () => webMediaPlayer.toggle(),
          play: () => webMediaPlayer.play(),
          pause: () => Promise.resolve(webMediaPlayer.pause()),
          seekTo: (positionMs) => Promise.resolve(webMediaPlayer.seekTo(positionMs)),
          setSpeed: (speed) => Promise.resolve(webMediaPlayer.setSpeed(speed)),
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
    const { mediaPlayer } = await import('../platform/capacitor/mediaPlayer');
    await mediaPlayer.addListener('position', (event) => {
      usePlayerStore.getState().syncPosition(event.positionMs, event.durationMs, event.isPlaying);
    });
    await mediaPlayer.addListener('state', (event) => {
      if (event.action) {
        usePlayerStore.getState().syncState('playing', undefined, event.action);
      } else if (event.state) {
        usePlayerStore.getState().syncState(event.state, event.uri);
      }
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
    if (shuffle && queue.length > 1) {
      let candidate = currentIndex;
      while (candidate === currentIndex) candidate = Math.floor(Math.random() * queue.length);
      return candidate;
    }
    const nextIndex = currentIndex + 1;
    if (nextIndex < queue.length) return nextIndex;
    return repeat === 'all' ? 0 : -1;
  };

  return {
    current: null,
    queue: [],
    isPlaying: false,
    positionMs: 0,
    durationMs: 0,
    speed: 1,
    shuffle: false,
    repeat: 'off',
    sleepAt: null,
    expanded: false,

    play: (entry, queue = [entry], startPositionMs = 0) => {
      set({ current: entry, queue, positionMs: startPositionMs, durationMs: 0, isPlaying: true });
      void controls()
        .then(async (api) => {
          await api.open(entry.uri, { title: entry.title, artist: entry.artist, mime: entry.mime, startPositionMs });
          await api.setSpeed(get().speed);
        })
        .catch(() => set({ isPlaying: false }));
    },

    toggle: () => {
      const wasPlaying = get().isPlaying;
      set({ isPlaying: !wasPlaying });
      void controls()
        .then((api) => (wasPlaying ? api.pause() : api.play()))
        .catch(() => set({ isPlaying: wasPlaying }));
    },

    next: () => {
      const index = pickNextIndex();
      if (index === -1) {
        set({ isPlaying: false, positionMs: 0 });
        return;
      }
      const { queue } = get();
      get().play(queue[index], queue);
    },

    previous: () => {
      const { queue, current, positionMs } = get();
      if (!current) return;
      if (positionMs > 4000) {
        void get().seekTo(0);
        return;
      }
      const index = Math.max(0, queue.findIndex((entry) => entry.id === current.id) - 1);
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

    setRepeat: (mode) => set({ repeat: mode }),
    toggleShuffle: () => set((state) => ({ shuffle: !state.shuffle })),

    setSleep: (minutes) => set({ sleepAt: minutes ? Date.now() + minutes * 60_000 : null }),

    enqueue: (entry, position) =>
      set((state) => {
        const queue = state.queue.filter((existing) => existing.id !== entry.id);
        if (position === 'next') {
          const currentIndex = queue.findIndex((existing) => existing.id === state.current?.id);
          queue.splice(currentIndex + 1, 0, entry);
        } else {
          queue.push(entry);
        }
        return { queue };
      }),

    removeFromQueue: (id) => set((state) => ({ queue: state.queue.filter((entry) => entry.id !== id) })),

    moveInQueue: (id, direction) =>
      set((state) => {
        const index = state.queue.findIndex((entry) => entry.id === id);
        const target = index + direction;
        if (index === -1 || target < 0 || target >= state.queue.length) return {};
        const queue = [...state.queue];
        [queue[index], queue[target]] = [queue[target], queue[index]];
        return { queue };
      }),

    moveToQueuePosition: (id, targetId) => set((state) => {
      if (id === targetId) return {};
      const from = state.queue.findIndex((entry) => entry.id === id);
      const target = state.queue.findIndex((entry) => entry.id === targetId);
      if (from === -1 || target === -1) return {};
      const queue = [...state.queue];
      const [moved] = queue.splice(from, 1);
      queue.splice(target, 0, moved);
      return { queue };
    }),

    setExpanded: (open) => set({ expanded: open }),

    close: () => {
      void controls()
        .then((api) => api.pause())
        .catch(() => undefined);
      set({ current: null, isPlaying: false, positionMs: 0, durationMs: 0, expanded: false });
    },

    syncPosition: (positionMs, durationMs, isPlaying) => {
      const { sleepAt } = get();
      set({ positionMs, durationMs, isPlaying });
      if (sleepAt && Date.now() >= sleepAt) {
        set({ sleepAt: null, isPlaying: false });
        void controls().then((api) => api.pause()).catch(() => undefined);
      }
    },

    syncState: (state, uri, action) => {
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
          void get().seekTo(0);
        } else {
          get().next();
        }
      }
    },
  };
});
