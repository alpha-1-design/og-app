import { create } from 'zustand';

interface ChromeState {
  /**
   * The note editor's in-app keyboard occupies the bottom of the screen. The
   * bottom navigation steps aside (instead of collapsing into its restore
   * bubble) so the keyboard can sit where the system keyboard would.
   */
  keyboardOpen: boolean;
  setKeyboardOpen: (keyboardOpen: boolean) => void;
  /** A note is being edited on a compact screen; its toolbar owns the bottom edge. */
  noteEditorOpen: boolean;
  setNoteEditorOpen: (noteEditorOpen: boolean) => void;
}

export const useChromeStore = create<ChromeState>((set) => ({
  keyboardOpen: false,
  setKeyboardOpen: (keyboardOpen) => set({ keyboardOpen }),
  noteEditorOpen: false,
  setNoteEditorOpen: (noteEditorOpen) => set({ noteEditorOpen }),
}));
