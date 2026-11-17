import { create } from 'zustand';
import type { OgItem } from '../types/OgItem';
import { loadLibraryItems, removeLibraryItem, upsertLibraryItem, upsertLibraryItems } from '../services/libraryStorage';

interface LibraryStorage {
  load: () => Promise<OgItem[]>;
  upsert: (item: OgItem) => Promise<void>;
  upsertMany?: (items: OgItem[]) => Promise<void>;
  remove: (id: string) => Promise<void>;
}

interface LibraryState {
  items: OgItem[];
  initialized: boolean;
  loading: boolean;
  error: string | null;
  initialize: () => Promise<void>;
  /** Re-reads storage after a background discovery scan; safe to call repeatedly. */
  refresh: () => Promise<void>;
  upsertItem: (item: OgItem) => Promise<void>;
  /** Batch write + one state update; used by scanning so thousands of files land together. */
  upsertItems: (items: OgItem[]) => Promise<void>;
  removeItem: (id: string) => Promise<void>;
}

const storage: LibraryStorage = {
  load: loadLibraryItems,
  upsert: upsertLibraryItem,
  upsertMany: upsertLibraryItems,
  remove: removeLibraryItem,
};

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function createLibraryStore(libraryStorage: LibraryStorage = storage) {
  let initialization: Promise<void> | null = null;

  return create<LibraryState>()((set, get) => ({
    items: [],
    initialized: false,
    loading: false,
    error: null,
    initialize: () => {
      if (get().initialized) return Promise.resolve();
      if (initialization) return initialization;

      set({ loading: true, error: null });
      initialization = Promise.resolve()
        .then(() => libraryStorage.load())
        .then((items) => set({ items, initialized: true }))
        .catch((error: unknown) => {
          set({ error: errorMessage(error) });
          throw error;
        })
        .finally(() => {
          initialization = null;
          set({ loading: false });
        });
      return initialization;
    },
    refresh: async () => {
      set({ error: null });
      try {
        const items = await libraryStorage.load();
        set({ items, initialized: true });
      } catch (error) {
        set({ error: errorMessage(error) });
        throw error;
      }
    },
    upsertItem: async (item) => {
      set({ error: null });
      try {
        await libraryStorage.upsert(item);
        set((state) => ({ items: [...state.items.filter(({ id }) => id !== item.id), item] }));
      } catch (error) {
        set({ error: errorMessage(error) });
        throw error;
      }
    },
    upsertItems: async (incoming) => {
      if (incoming.length === 0) return;
      set({ error: null });
      try {
        if (libraryStorage.upsertMany) await libraryStorage.upsertMany(incoming);
        else for (const item of incoming) await libraryStorage.upsert(item);
        set((state) => {
          const byId = new Map(state.items.map((item) => [item.id, item]));
          for (const item of incoming) byId.set(item.id, item);
          return { items: [...byId.values()] };
        });
      } catch (error) {
        set({ error: errorMessage(error) });
        throw error;
      }
    },
    removeItem: async (id) => {
      set({ error: null });
      try {
        await libraryStorage.remove(id);
        set((state) => ({ items: state.items.filter((item) => item.id !== id) }));
      } catch (error) {
        set({ error: errorMessage(error) });
        throw error;
      }
    },
  }));
}

export const useLibraryStore = createLibraryStore();
