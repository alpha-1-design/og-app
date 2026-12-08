import { create } from 'zustand';
import type { DatabaseApi } from '../platform';
import { getPlatform } from '../platform/runtime';
import type { Playlist } from '../types/Playlist';
import {
  addTracks,
  makePlaylist,
  playlistNameError,
  PLAYLIST_STORE,
  removeTrack,
  renamePlaylist,
  sanitizePlaylist,
} from '../services/playlists';

interface PlaylistState {
  playlists: Playlist[];
  initialized: boolean;
  loading: boolean;
  error: string | null;
  initialize: () => Promise<void>;
  create: (name: string) => Promise<Playlist>;
  rename: (id: string, name: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
  addItems: (id: string, itemIds: string[]) => Promise<void>;
  removeItem: (id: string, itemId: string) => Promise<void>;
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function newId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `playlist-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function createPlaylistStore(database: DatabaseApi) {
  let initialization: Promise<void> | null = null;

  return create<PlaylistState>()((set, get) => {
    const save = async (playlist: Playlist) => {
      await database.put(PLAYLIST_STORE, playlist);
      set((state) => {
        const exists = state.playlists.some((entry) => entry.id === playlist.id);
        const playlists = exists
          ? state.playlists.map((entry) => (entry.id === playlist.id ? playlist : entry))
          : [...state.playlists, playlist];
        return { playlists: playlists.sort((a, b) => a.name.localeCompare(b.name)) };
      });
    };

    return {
      playlists: [],
      initialized: false,
      loading: false,
      error: null,
      initialize: () => {
        if (get().initialized) return Promise.resolve();
        if (initialization) return initialization;
        set({ loading: true, error: null });
        initialization = database.all<unknown>(PLAYLIST_STORE)
          .then((rows) => {
            const playlists = rows
              .map(sanitizePlaylist)
              .filter((playlist): playlist is Playlist => playlist !== null)
              .sort((a, b) => a.name.localeCompare(b.name));
            set({ playlists, initialized: true });
          })
          .catch((error: unknown) => {
            set({ error: message(error) });
            throw error;
          })
          .finally(() => {
            initialization = null;
            set({ loading: false });
          });
        return initialization;
      },
      create: async (name) => {
        const error = playlistNameError(name, get().playlists);
        if (error) throw new Error(error);
        const playlist = makePlaylist(name, newId());
        set({ error: null });
        try {
          await save(playlist);
          return playlist;
        } catch (cause) {
          set({ error: message(cause) });
          throw cause;
        }
      },
      rename: async (id, name) => {
        const current = get().playlists.find((entry) => entry.id === id);
        if (!current) throw new Error('That playlist no longer exists.');
        const error = playlistNameError(name, get().playlists, id);
        if (error) throw new Error(error);
        const updated = renamePlaylist(current, name);
        await save(updated);
      },
      remove: async (id) => {
        await database.remove(PLAYLIST_STORE, id);
        set((state) => ({ playlists: state.playlists.filter((entry) => entry.id !== id) }));
      },
      addItems: async (id, itemIds) => {
        const current = get().playlists.find((entry) => entry.id === id);
        if (!current) throw new Error('That playlist no longer exists.');
        await save(addTracks(current, itemIds));
      },
      removeItem: async (id, itemId) => {
        const current = get().playlists.find((entry) => entry.id === id);
        if (!current) return;
        await save(removeTrack(current, itemId));
      },
    };
  });
}

export const usePlaylistStore = createPlaylistStore(getPlatform().database);
