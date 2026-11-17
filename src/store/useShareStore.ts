import { create } from 'zustand';
import type { OgItem } from '../types/OgItem';

interface ShareState {
  item: OgItem | null;
  open: (item: OgItem) => void;
  close: () => void;
}

/** One share sheet for notes and media so sharing always shows the same preview and privacy guard. */
export const useShareStore = create<ShareState>()((set) => ({
  item: null,
  open: (item) => set({ item }),
  close: () => set({ item: null }),
}));
