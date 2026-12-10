import { create } from 'zustand';
import type { DatabaseApi } from '../platform';
import { getPlatform } from '../platform/runtime';
import { mediaPlayer } from '../platform/capacitor/mediaPlayer';
import {
  DEFAULT_EQUALIZER,
  engineSettings,
  normalizeEqualizerSettings,
  upsertCustomPreset,
  withBand,
  withBands,
  withBypass,
  withEffect,
  withOutput,
  withPreset,
  withReverb,
  applyCustomPreset,
  removeCustomPreset,
  forgetOutputPreset,
  rememberOutputPreset,
  markCustom,
  type EqualizerSettings,
  type OutputProfile,
  type ReverbPreset,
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
  setBands: (gains: number[]) => Promise<void>;
  setEffect: (effect: 'bassBoost' | 'virtualizer' | 'loudness', value: number) => Promise<void>;
  setReverb: (reverb: ReverbPreset) => Promise<void>;
  setOutput: (output: OutputProfile) => Promise<void>;
  setAutoHeadroom: (enabled: boolean) => Promise<void>;
  applyDetectedOutput: (profile: OutputProfile) => Promise<void>;
  setBypass: (bypass: boolean) => Promise<void>;
  saveCustomPreset: (label: string) => Promise<void>;
  loadCustomPreset: (id: string) => Promise<void>;
  deleteCustomPreset: (id: string) => Promise<void>;
  rememberOutput: () => Promise<void>;
  forgetOutput: () => Promise<void>;
  markCustom: () => Promise<void>;
}

/** Sends the current sound to whichever engine is playing. */
async function applyEqualizer(settings: EqualizerSettings): Promise<void> {
  const engine = engineSettings(settings);
  if (getPlatform().kind === 'capacitor') {
    // No session yet is not an error: the service applies the sound when it starts.
    await mediaPlayer.setEqualizer(engine).catch(() => undefined);
    return;
  }
  const { applyWebEqualizer } = await import('../platform/web/equalizer');
  await applyWebEqualizer(engine);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function newPresetId(): string {
  const random = globalThis.crypto?.randomUUID?.();
  return random ? `custom-${random}` : `custom-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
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
        const settings = { ...get().settings, enabled, bypass: enabled ? false : get().settings.bypass };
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
      setBands: async (gains) => {
        await save(withBands(get().settings, gains));
      },
      setEffect: async (effect, value) => {
        await save(withEffect(get().settings, effect, value));
      },
      setReverb: async (reverb) => {
        await save(withReverb(get().settings, reverb));
      },
      setOutput: async (output) => {
        await save(withOutput(get().settings, output));
      },
      setAutoHeadroom: async (enabled) => {
        await save({ ...get().settings, autoHeadroom: enabled });
      },
      applyDetectedOutput: async (profile) => {
        const current = get().settings;
        // Only a remembered sound is worth overwriting the current curve.
        if (current.output === profile && !current.outputPresets?.[profile]) return;
        await save(withOutput(current, profile));
      },
      setBypass: async (bypass) => {
        const settings = withBypass(get().settings, bypass);
        set({ settings });
        await applyEqualizer(settings);
      },
      saveCustomPreset: async (label) => {
        const current = get().settings;
        const preset = {
          id: newPresetId(),
          label,
          gains: current.gains,
          bassBoost: current.bassBoost,
          virtualizer: current.virtualizer,
          loudness: current.loudness,
          reverb: current.reverb,
        };
        await save(upsertCustomPreset(current, preset));
      },
      loadCustomPreset: async (id) => {
        await save(applyCustomPreset(get().settings, id));
      },
      deleteCustomPreset: async (id) => {
        await save(removeCustomPreset(get().settings, id));
      },
      rememberOutput: async () => {
        const current = get().settings;
        await save(rememberOutputPreset(current, current.output));
      },
      forgetOutput: async () => {
        const current = get().settings;
        await save(forgetOutputPreset(current, current.output));
      },
      markCustom: async () => {
        await save(markCustom(get().settings));
      },
    };
  });
}

export const useEqualizerStore = createEqualizerStore(getPlatform().database);
