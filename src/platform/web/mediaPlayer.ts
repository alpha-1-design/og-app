export interface WebPlaybackPosition {
  uri: string;
  positionMs: number;
  durationMs: number;
  isPlaying: boolean;
}

export interface WebPlaybackState {
  uri?: string;
  state: 'playing' | 'paused' | 'ended';
}

type PositionListener = (event: WebPlaybackPosition) => void;
type StateListener = (event: WebPlaybackState) => void;

const positionListeners = new Set<PositionListener>();
const stateListeners = new Set<StateListener>();

let element: HTMLAudioElement | null = null;
let wired = false;
let pendingSeekMs = 0;
let sleepStartTimer: ReturnType<typeof setTimeout> | undefined;
let sleepFadeTimer: ReturnType<typeof setInterval> | undefined;

function currentUri(audio: HTMLAudioElement | null): string {
  return audio?.currentSrc || audio?.src || '';
}

function durationMs(audio: HTMLAudioElement | null): number {
  return audio && Number.isFinite(audio.duration) ? Math.max(0, audio.duration * 1000) : 0;
}

function emitPosition(): void {
  const audio = element;
  if (!audio || positionListeners.size === 0) return;
  const event: WebPlaybackPosition = {
    uri: currentUri(audio),
    positionMs: Math.max(0, audio.currentTime * 1000),
    durationMs: durationMs(audio),
    isPlaying: !audio.paused && !audio.ended,
  };
  positionListeners.forEach((listener) => listener(event));
}

function emitState(state: WebPlaybackState['state']): void {
  const event: WebPlaybackState = { uri: currentUri(element), state };
  stateListeners.forEach((listener) => listener(event));
}

function audioElement(): HTMLAudioElement {
  if (element) return element;
  const audio = new Audio();
  audio.preload = 'metadata';
  audio.addEventListener('timeupdate', emitPosition);
  audio.addEventListener('durationchange', emitPosition);
  audio.addEventListener('loadedmetadata', () => {
    if (pendingSeekMs > 0 && Number.isFinite(audio.duration)) {
      audio.currentTime = Math.min(audio.duration, pendingSeekMs / 1000);
      pendingSeekMs = 0;
    }
    emitPosition();
  });
  audio.addEventListener('play', () => emitState('playing'));
  audio.addEventListener('pause', () => emitState('paused'));
  audio.addEventListener('ended', () => {
    emitPosition();
    emitState('ended');
  });
  element = audio;
  wired = true;
  return audio;
}

async function play(): Promise<void> {
  const audio = audioElement();
  await audio.play();
  emitPosition();
}

function pause(): void {
  audioElement()?.pause();
  emitPosition();
}

/** The one audio element, exposed so the web equalizer can tap its output. */
export function mediaElementForEqualizer(): HTMLAudioElement {
  return audioElement();
}

/** Same behaviour as Android: fade the last 15 s, then pause. 0 cancels. */
export function setWebSleepFade(delayMs: number): void {
  if (sleepStartTimer) clearTimeout(sleepStartTimer);
  if (sleepFadeTimer) clearInterval(sleepFadeTimer);
  sleepStartTimer = undefined;
  sleepFadeTimer = undefined;
  const audio = audioElement();
  audio.volume = 1;
  if (!Number.isFinite(delayMs) || delayMs <= 0) return;
  const fadeMs = Math.min(15_000, delayMs);
  const startAt = Math.max(0, delayMs - fadeMs);
  sleepStartTimer = setTimeout(() => {
    const startedAt = Date.now();
    sleepFadeTimer = setInterval(() => {
      const elapsed = Date.now() - startedAt;
      if (elapsed >= fadeMs) {
        if (sleepFadeTimer) clearInterval(sleepFadeTimer);
        sleepFadeTimer = undefined;
        audio.pause();
        audio.volume = 1;
        return;
      }
      audio.volume = Math.max(0.04, 1 - elapsed / fadeMs);
    }, 250);
  }, startAt);
}

/** Browser playback for local/sample tracks. Native builds use the Capacitor plugin. */
export const webMediaPlayer = {
  async open(
    uri: string,
    options: { title?: string; artist?: string; mime?: string; startPositionMs?: number } = {},
  ): Promise<WebPlaybackPosition> {
    const audio = audioElement();
    const start = Math.max(0, options.startPositionMs ?? 0);
    pendingSeekMs = start;
    audio.pause();
    audio.src = uri;
    audio.load();
    if (start > 0 && audio.readyState >= HTMLMediaElement.HAVE_METADATA) {
      audio.currentTime = Math.min(audio.duration || start / 1000, start / 1000);
      pendingSeekMs = 0;
    }
    await audio.play();
    emitPosition();
    return {
      uri,
      positionMs: Math.max(0, audio.currentTime * 1000),
      durationMs: durationMs(audio),
      isPlaying: !audio.paused,
    };
  },

  play,

  async toggle(): Promise<void> {
    const audio = audioElement();
    if (audio.paused) await play();
    else pause();
  },

  pause,

  seekTo(positionMs: number): void {
    const audio = audioElement();
    const seconds = Math.max(0, positionMs) / 1000;
    pendingSeekMs = Math.max(0, positionMs);
    if (audio.readyState >= HTMLMediaElement.HAVE_METADATA) {
      audio.currentTime = Math.min(audio.duration || seconds, seconds);
      pendingSeekMs = 0;
    }
    emitPosition();
  },

  setSpeed(speed: number): void {
    if (!Number.isFinite(speed)) return;
    audioElement().playbackRate = Math.min(4, Math.max(0.25, speed));
  },

  addListener(eventName: 'position' | 'state', listener: PositionListener | StateListener): { remove(): void } {
    if (!wired) audioElement();
    if (eventName === 'position') {
      const position = listener as PositionListener;
      positionListeners.add(position);
      return { remove: () => positionListeners.delete(position) };
    }
    const state = listener as StateListener;
    stateListeners.add(state);
    return { remove: () => stateListeners.delete(state) };
  },
};
