import { create } from 'zustand';

export type Module = 'home' | 'notes' | 'files' | 'projects' | 'music' | 'movies' | 'search' | 'vault' | 'settings';

interface OgState {
  currentModule: Module;
  pendingItemId: string | null;
  setModule: (module: Module) => void;
  openItem: (module: Module, itemId: string) => void;
  clearPendingItem: () => void;
  theme: string;
  setTheme: (theme: string) => void;
}

export const useOgStore = create<OgState>((set) => ({
  currentModule: 'home',
  pendingItemId: null,
  setModule: (currentModule) => set({ currentModule, pendingItemId: null }),
  openItem: (currentModule, pendingItemId) => set({ currentModule, pendingItemId }),
  clearPendingItem: () => set({ pendingItemId: null }),
  theme: 'light',
  setTheme: (theme) => set({ theme }),
}));
