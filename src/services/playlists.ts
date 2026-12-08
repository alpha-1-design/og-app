import type { OgItem } from '../types/OgItem';
import type { Playlist } from '../types/Playlist';

export const PLAYLIST_STORE = 'playlists';
export const MAX_PLAYLIST_NAME = 60;

export function playlistNameError(name: string, existing: Playlist[], ignoreId?: string): string | null {
  const clean = name.trim();
  if (!clean) return 'Give the playlist a name.';
  if (clean.length > MAX_PLAYLIST_NAME) return `Keep the name under ${MAX_PLAYLIST_NAME} characters.`;
  const duplicate = existing.some((playlist) =>
    playlist.id !== ignoreId && playlist.name.localeCompare(clean, undefined, { sensitivity: 'base' }) === 0,
  );
  return duplicate ? 'You already have a playlist with that name.' : null;
}

export function makePlaylist(name: string, id: string, now = Date.now()): Playlist {
  return { id, name: name.trim(), itemIds: [], createdAt: now, updatedAt: now };
}

/** Reads a stored playlist, returning null for shapes this build cannot use. */
export function sanitizePlaylist(value: unknown): Playlist | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Partial<Playlist>;
  if (typeof record.id !== 'string' || !record.id || typeof record.name !== 'string' || !record.name.trim()) return null;
  const itemIds = Array.isArray(record.itemIds)
    ? [...new Set(record.itemIds.filter((id): id is string => typeof id === 'string' && id.length > 0))]
    : [];
  const createdAt = typeof record.createdAt === 'number' && Number.isFinite(record.createdAt) ? record.createdAt : Date.now();
  return {
    id: record.id,
    name: record.name.trim().slice(0, MAX_PLAYLIST_NAME),
    itemIds,
    createdAt,
    updatedAt: typeof record.updatedAt === 'number' && Number.isFinite(record.updatedAt) ? record.updatedAt : createdAt,
  };
}

/** The playlist's tracks, in playlist order, skipping anything gone from the library. */
export function playlistTracks(playlist: Playlist, items: OgItem[]): OgItem[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  return playlist.itemIds.flatMap((id) => {
    const item = byId.get(id);
    return item ? [item] : [];
  });
}

export function addTracks(playlist: Playlist, ids: string[], now = Date.now()): Playlist {
  const added = ids.filter((id) => !playlist.itemIds.includes(id));
  if (added.length === 0) return playlist;
  return { ...playlist, itemIds: [...playlist.itemIds, ...added], updatedAt: now };
}

export function removeTrack(playlist: Playlist, id: string, now = Date.now()): Playlist {
  if (!playlist.itemIds.includes(id)) return playlist;
  return { ...playlist, itemIds: playlist.itemIds.filter((current) => current !== id), updatedAt: now };
}

export function renamePlaylist(playlist: Playlist, name: string, now = Date.now()): Playlist {
  const clean = name.trim().slice(0, MAX_PLAYLIST_NAME);
  if (!clean || clean === playlist.name) return playlist;
  return { ...playlist, name: clean, updatedAt: now };
}

/** "12 tracks · updated 3 days ago" for the playlist list. */
export function describePlaylist(playlist: Playlist): string {
  const count = playlist.itemIds.length;
  return `${count} ${count === 1 ? 'track' : 'tracks'}`;
}
