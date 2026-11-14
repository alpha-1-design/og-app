import { create } from 'zustand';
import type { DatabaseApi } from '../platform';
import { getPlatform } from '../platform/runtime';

const KEYBOARD_STORE = 'app-settings';
const KEYBOARD_ID = 'local-keyboard';

export type KeyboardSide = 'left' | 'right';
export type KeySize = 'comfortable' | 'compact';

export interface LocalKeyboard {
  id: string;
  enabled: boolean;
  numbersRow: boolean;
  keySize: KeySize;
  /** Which half of a landscape screen the note pad occupies; the keyboard takes the other. */
  side: KeyboardSide;
  haptics: boolean;
}

const DEFAULT_KEYBOARD: LocalKeyboard = {
  id: KEYBOARD_ID,
  enabled: false,
  numbersRow: true,
  keySize: 'comfortable',
  side: 'left',
  haptics: true,
};

interface KeyboardState {
  keyboard: LocalKeyboard;
  loading: boolean;
  saving: boolean;
  error: string | null;
  load: () => Promise<void>;
  update: (patch: Partial<Omit<LocalKeyboard, 'id'>>) => Promise<void>;
}

function isLocalKeyboard(value: unknown): value is LocalKeyboard {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return (
    record.id === KEYBOARD_ID &&
    typeof record.enabled === 'boolean' &&
    typeof record.numbersRow === 'boolean' &&
    (record.keySize === 'comfortable' || record.keySize === 'compact') &&
    (record.side === 'left' || record.side === 'right') &&
    typeof record.haptics === 'boolean'
  );
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function createKeyboardStore(database: DatabaseApi) {
  return create<KeyboardState>()((set, get) => ({
    keyboard: DEFAULT_KEYBOARD,
    loading: false,
    saving: false,
    error: null,
    load: async () => {
      set({ loading: true, error: null });
      try {
        const stored = await database.get<unknown>(KEYBOARD_STORE, KEYBOARD_ID);
        if (stored !== undefined && !isLocalKeyboard(stored)) {
          throw new TypeError('Saved keyboard settings are invalid.');
        }
        set({ keyboard: stored === undefined ? DEFAULT_KEYBOARD : stored, error: null });
      } catch (error) {
        set({ error: errorMessage(error) });
        throw error;
      } finally {
        set({ loading: false });
      }
    },
    update: async (patch) => {
      const keyboard: LocalKeyboard = { ...get().keyboard, ...patch };
      set({ saving: true, error: null });
      try {
        await database.put(KEYBOARD_STORE, keyboard);
        set({ keyboard, error: null });
      } catch (error) {
        set({ error: errorMessage(error) });
        throw error;
      } finally {
        set({ saving: false });
      }
    },
  }));
}

export const useKeyboardStore = createKeyboardStore(getPlatform().database);
