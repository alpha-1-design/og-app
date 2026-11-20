import { create } from 'zustand';

interface ChromeState {
  /**
   * The note editor's in-app keyboard occupies the bottom of the screen. The
   * bottom navigation steps aside (instead of collapsing into its restore
   * bubble) so the keyboard can sit where the system keyboard would.
   */
  keyboardOpen: boolean;
  setKeyboardOpen: (keyboardOpen: boolean) => void;
}

export const useChromeStore = create<ChromeState>((set) => ({
  keyboardOpen: false,
  setKeyboardOpen: (keyboardOpen) => set({ keyboardOpen }),
}));
