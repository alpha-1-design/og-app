import { create } from 'zustand';

export type Module = 'home' | 'notes' | 'files' | 'projects' | 'music' | 'movies' | 'search' | 'vault' | 'settings';

interface OgState {
  currentModule: Module;
  setModule: (module: Module) => void;
  theme: string;
  setTheme: (theme: string) => void;
}

export const useOgStore = create<OgState>((set) => ({
  currentModule: 'notes',
  setModule: (currentModule) => set({ currentModule }),
  theme: 'light',
  setTheme: (theme) => set({ theme }),
}));
