import type { PlayerEntry, RepeatMode } from '../store/usePlayerStore';

/**
 * What OG remembers about the last session. Deliberately small: enough to put
 * the same track back on the mini player and resume where it stopped, without
 * storing anything that belongs to the library database.
 */
export interface PlayerSnapshot {
  version: 1;
  current: PlayerEntry;
  queue: PlayerEntry[];
  positionMs: number;
  speed: number;
  shuffle: boolean;
  repeat: RepeatMode;
}

const SESSION_KEY = 'og.playerSession';
const MAX_QUEUE = 200;

function isEntry(value: unknown): value is PlayerEntry {
  if (!value || typeof value !== 'object') return false;
  const entry = value as Partial<PlayerEntry>;
  return typeof entry.id === 'string'
    && entry.id.length > 0
    && typeof entry.title === 'string'
    && typeof entry.uri === 'string'
    && entry.uri.length > 0;
}

function isRepeat(value: unknown): value is RepeatMode {
  return value === 'off' || value === 'all' || value === 'one';
}

/** Parses a stored snapshot, rejecting shapes this build cannot trust. */
export function parsePlayerSnapshot(raw: string | null): PlayerSnapshot | null {
  if (!raw) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
  if (!value || typeof value !== 'object') return null;
  const record = value as Partial<PlayerSnapshot>;
  if (record.version !== 1 || !isEntry(record.current)) return null;
  const queue = Array.isArray(record.queue) ? record.queue.filter(isEntry) : [];
  const positionMs = typeof record.positionMs === 'number' && Number.isFinite(record.positionMs)
    ? Math.max(0, record.positionMs)
    : 0;
  const speed = typeof record.speed === 'number' && Number.isFinite(record.speed)
    ? Math.min(4, Math.max(0.25, record.speed))
    : 1;
  const current = record.current;
  return {
    version: 1,
    current,
    queue: queue.some((entry) => entry.id === current.id) ? queue : [current, ...queue],
    positionMs,
    speed,
    shuffle: record.shuffle === true,
    repeat: isRepeat(record.repeat) ? record.repeat : 'off',
  };
}

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function readPlayerSnapshot(): PlayerSnapshot | null {
  const store = storage();
  if (!store) return null;
  try {
    return parsePlayerSnapshot(store.getItem(SESSION_KEY));
  } catch {
    return null;
  }
}

export function writePlayerSnapshot(snapshot: Omit<PlayerSnapshot, 'version'>): void {
  const store = storage();
  if (!store) return;
  const payload: PlayerSnapshot = {
    ...snapshot,
    version: 1,
    positionMs: Math.max(0, Math.round(snapshot.positionMs)),
    queue: snapshot.queue.slice(0, MAX_QUEUE),
  };
  try {
    store.setItem(SESSION_KEY, JSON.stringify(payload));
  } catch {
    // A full or blocked store only costs the resume; playback still works.
  }
}

export function clearPlayerSnapshot(): void {
  const store = storage();
  if (!store) return;
  try {
    store.removeItem(SESSION_KEY);
  } catch {
    // Nothing to do.
  }
}
