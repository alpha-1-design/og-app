import { create } from 'zustand';
import type { OgItem } from '../types/OgItem';
import { loadLibraryItems, removeLibraryItem, upsertLibraryItem } from '../services/libraryStorage';

interface LibraryStorage {
  load: () => Promise<OgItem[]>;
  upsert: (item: OgItem) => Promise<void>;
  remove: (id: string) => Promise<void>;
}

interface LibraryState {
  items: OgItem[];
  initialized: boolean;
  loading: boolean;
  error: string | null;
  initialize: () => Promise<void>;
  upsertItem: (item: OgItem) => Promise<void>;
  removeItem: (id: string) => Promise<void>;
}

const storage: LibraryStorage = {
  load: loadLibraryItems,
  upsert: upsertLibraryItem,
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
