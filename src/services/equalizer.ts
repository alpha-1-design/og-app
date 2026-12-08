/** Band centres shared by the Android equalizer and the web fallback. */
export const EQ_FREQUENCIES = [60, 230, 910, 3600, 14000] as const;
export const EQ_GAIN_LIMIT = 12;
export const EQ_PRESET_CUSTOM = 'custom';

export interface EqualizerSettings {
  enabled: boolean;
  preset: string;
  /** One gain in dB per entry in EQ_FREQUENCIES. */
  gains: number[];
}

export interface EqualizerPreset {
  id: string;
  label: string;
  gains: number[];
}

export const EQ_PRESETS: EqualizerPreset[] = [
  { id: 'flat', label: 'Flat', gains: [0, 0, 0, 0, 0] },
  { id: 'bass', label: 'Bass', gains: [8, 5, 1, 0, 1] },
  { id: 'warm', label: 'Warm', gains: [4, 2, 0, 1, 3] },
  { id: 'vocal', label: 'Vocal', gains: [-2, 0, 4, 4, 1] },
  { id: 'rock', label: 'Rock', gains: [5, 3, -1, 3, 5] },
  { id: 'pop', label: 'Pop', gains: [-1, 2, 4, 2, -1] },
  { id: 'jazz', label: 'Jazz', gains: [3, 1, 2, 2, 3] },
  { id: 'classical', label: 'Classical', gains: [4, 2, -1, 3, 4] },
];

export const DEFAULT_EQUALIZER: EqualizerSettings = { enabled: false, preset: 'flat', gains: [0, 0, 0, 0, 0] };

export function clampGain(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(-EQ_GAIN_LIMIT, Math.min(EQ_GAIN_LIMIT, Math.round(value)));
}

export function normalizeGains(values: unknown): number[] {
  const list = Array.isArray(values) ? values : [];
  return EQ_FREQUENCIES.map((_, index) => clampGain(Number(list[index] ?? 0)));
}

/** Older builds and hand-edited settings still load as a usable equalizer. */
export function normalizeEqualizerSettings(value: unknown): EqualizerSettings {
  if (!value || typeof value !== 'object') return DEFAULT_EQUALIZER;
  const record = value as Partial<EqualizerSettings>;
  const preset = typeof record.preset === 'string' && isPresetId(record.preset) ? record.preset : EQ_PRESET_CUSTOM;
  return {
    enabled: record.enabled === true,
    preset,
    gains: normalizeGains(record.gains),
  };
}

export function isPresetId(id: string): boolean {
  return EQ_PRESETS.some((preset) => preset.id === id);
}

export function presetGains(id: string): number[] {
  return [...(EQ_PRESETS.find((preset) => preset.id === id)?.gains ?? DEFAULT_EQUALIZER.gains)];
}

export function withPreset(settings: EqualizerSettings, id: string): EqualizerSettings {
  if (!isPresetId(id)) return settings;
  return { ...settings, preset: id, gains: presetGains(id) };
}

export function withBand(settings: EqualizerSettings, band: number, gain: number): EqualizerSettings {
  if (band < 0 || band >= EQ_FREQUENCIES.length) return settings;
  const gains = [...settings.gains];
  gains[band] = clampGain(gain);
  return { ...settings, preset: EQ_PRESET_CUSTOM, gains };
}

export function bandLabel(hz: number): string {
  return hz >= 1000 ? `${hz / 1000}k` : String(hz);
}

/** A short read-out for the menu row: "Rock · +5/+3/-1/+3/+5 dB". */
export function describeEqualizer(settings: EqualizerSettings): string {
  if (!settings.enabled) return 'Off';
  const preset = EQ_PRESETS.find((entry) => entry.id === settings.preset);
  if (preset) return preset.label;
  return settings.gains.map((gain) => (gain > 0 ? `+${gain}` : String(gain))).join('/');
}
