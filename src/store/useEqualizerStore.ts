import { create } from 'zustand';
import type { DatabaseApi } from '../platform';
import { getPlatform } from '../platform/runtime';
import { mediaPlayer } from '../platform/capacitor/mediaPlayer';
import {
  DEFAULT_EQUALIZER,
  normalizeEqualizerSettings,
  withBand,
  withPreset,
  type EqualizerSettings,
} from '../services/equalizer';

const SETTINGS_STORE = 'app-settings';
const SETTINGS_ID = 'equalizer';

interface EqualizerState {
  settings: EqualizerSettings;
  loaded: boolean;
  saving: boolean;
  error: string | null;
  load: () => Promise<void>;
  setEnabled: (enabled: boolean) => Promise<void>;
  setPreset: (preset: string) => Promise<void>;
  setBand: (band: number, gain: number) => Promise<void>;
}

/** Sends the current curve to whichever engine is playing. */
async function applyEqualizer(settings: EqualizerSettings): Promise<void> {
  if (getPlatform().kind === 'capacitor') {
    // No session yet is not an error: the service applies the curve when it starts.
    await mediaPlayer.setEqualizer(settings).catch(() => undefined);
    return;
  }
  const { applyWebEqualizer } = await import('../platform/web/equalizer');
  await applyWebEqualizer(settings);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function createEqualizerStore(database: DatabaseApi) {
  return create<EqualizerState>()((set, get) => {
    const save = async (settings: EqualizerSettings) => {
      set({ settings, saving: true, error: null });
      try {
        await database.put(SETTINGS_STORE, { id: SETTINGS_ID, ...settings });
        set({ saving: false });
        await applyEqualizer(settings);
      } catch (error) {
        set({ saving: false, error: errorMessage(error) });
        throw error;
      }
    };

    return {
      settings: DEFAULT_EQUALIZER,
      loaded: false,
      saving: false,
      error: null,
      load: async () => {
        try {
          const stored = await database.get<unknown>(SETTINGS_STORE, SETTINGS_ID);
          const settings = normalizeEqualizerSettings(stored);
          set({ settings, loaded: true });
          await applyEqualizer(settings);
        } catch (error) {
          set({ loaded: true, error: errorMessage(error) });
        }
      },
      setEnabled: async (enabled) => {
        const settings = { ...get().settings, enabled };
        // Enabling builds the web graph inside the tap that asked for it.
        await applyEqualizer(settings);
        await save(settings);
      },
      setPreset: async (preset) => {
        await save(withPreset(get().settings, preset));
      },
      setBand: async (band, gain) => {
        await save(withBand(get().settings, band, gain));
      },
    };
  });
}

export const useEqualizerStore = createEqualizerStore(getPlatform().database);
