/** Ten bands, matching the familiar Lark Player equalizer layout. */
export const EQ_FREQUENCIES = [31, 63, 125, 250, 500, 1000, 2000, 4000, 8000, 16000] as const;
/** Older OG builds saved five bands at these centres. */
const LEGACY_EQ_FREQUENCIES = [60, 230, 910, 3600, 14000] as const;
export const EQ_GAIN_LIMIT = 12;
export const EQ_PRESET_CUSTOM = 'custom';

export const EQ_OUTPUT_PROFILES = ['auto', 'headphones', 'speaker', 'bluetooth'] as const;
export type OutputProfile = (typeof EQ_OUTPUT_PROFILES)[number];

export const EQ_OUTPUT_LABELS: Record<OutputProfile, string> = {
  auto: 'Auto',
  headphones: 'Headphones',
  speaker: 'Speaker',
  bluetooth: 'Bluetooth',
};

export const EQ_REVERB_PRESETS = ['off', 'smallRoom', 'mediumRoom', 'largeRoom', 'hall'] as const;
export type ReverbPreset = (typeof EQ_REVERB_PRESETS)[number];

export const EQ_REVERB_LABELS: Record<ReverbPreset, string> = {
  off: 'Off',
  smallRoom: 'Room',
  mediumRoom: 'Studio',
  largeRoom: 'Hall',
  hall: 'Arena',
};

export interface CustomEqualizerPreset {
  id: string;
  label: string;
  gains: number[];
  bassBoost: number;
  virtualizer: number;
  loudness: number;
  reverb: ReverbPreset;
}

export interface EqualizerSettings {
  enabled: boolean;
  preset: string;
  /** Five gains in dB, aligned with EQ_FREQUENCIES. */
  gains: number[];
  /** 0–100 percent, mapped to the native effect range. */
  bassBoost: number;
  virtualizer: number;
  loudness: number;
  reverb: ReverbPreset;
  output: OutputProfile;
  /** True while A/B comparing: settings are kept, engine is bypassed. */
  bypass: boolean;
  customPresets: CustomEqualizerPreset[];
  /** Saved sound for each listening setup, like Wavelet and Poweramp do. */
  outputPresets: Partial<Record<OutputProfile, string>>;
  /** Trims the output level when a curve or effect could clip. */
  autoHeadroom: boolean;
}

export interface EqualizerPreset {
  id: string;
  label: string;
  gains: number[];
  bassBoost: number;
  virtualizer: number;
  loudness: number;
  reverb: ReverbPreset;
}

export const EQ_PRESETS: EqualizerPreset[] = [
  { id: 'flat', label: 'Flat', gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], bassBoost: 0, virtualizer: 0, loudness: 0, reverb: 'off' },
  { id: 'hiphop', label: 'HipHop', gains: [5, 5, 3, 1, 0, 0, 0, 0, 0, 0], bassBoost: 60, virtualizer: 10, loudness: 20, reverb: 'off' },
  { id: 'rock', label: 'Rock', gains: [4, 3, 2, 1, 0, 0, 1, 2, 3, 3], bassBoost: 40, virtualizer: 20, loudness: 25, reverb: 'off' },
  { id: 'electronic', label: 'Electronic', gains: [5, 4, 3, 2, 0, -1, 0, 2, 4, 5], bassBoost: 45, virtualizer: 35, loudness: 25, reverb: 'smallRoom' },
  { id: 'metal', label: 'Heavy metal', gains: [4, 4, 3, 1, 0, 1, 2, 3, 4, 4], bassBoost: 35, virtualizer: 25, loudness: 30, reverb: 'off' },
  { id: 'rnb', label: 'R&B', gains: [4, 3, 2, 1, 0, 0, 1, 2, 2, 2], bassBoost: 45, virtualizer: 20, loudness: 20, reverb: 'smallRoom' },
  { id: 'folk', label: 'Folk', gains: [2, 2, 2, 1, 0, 0, 1, 1, 2, 2], bassBoost: 10, virtualizer: 25, loudness: 10, reverb: 'mediumRoom' },
  { id: 'bass', label: 'Bass booster', gains: [6, 6, 5, 3, 1, 0, 0, 0, 0, 0], bassBoost: 80, virtualizer: 0, loudness: 25, reverb: 'off' },
  { id: 'vocal', label: 'Vocal booster', gains: [-1, 0, 1, 2, 4, 5, 4, 2, 1, 0], bassBoost: 0, virtualizer: 20, loudness: 15, reverb: 'smallRoom' },
  { id: 'treble', label: 'Treble booster', gains: [0, 0, 0, 0, 0, 1, 3, 4, 5, 6], bassBoost: 0, virtualizer: 30, loudness: 18, reverb: 'off' },
  { id: 'warm', label: 'Warm', gains: [3, 2, 2, 1, 0, 0, 0, 1, 2, 3], bassBoost: 25, virtualizer: 12, loudness: 10, reverb: 'smallRoom' },
  { id: 'jazz', label: 'Jazz', gains: [2, 2, 1, 0, 0, 1, 2, 2, 3, 3], bassBoost: 15, virtualizer: 35, loudness: 10, reverb: 'mediumRoom' },
  { id: 'classical', label: 'Classical', gains: [3, 2, 1, 0, 0, 0, 1, 2, 3, 4], bassBoost: 10, virtualizer: 45, loudness: 10, reverb: 'largeRoom' },
  { id: 'cinema', label: 'Cinema', gains: [5, 4, 2, 1, 0, 0, 1, 3, 3, 2], bassBoost: 55, virtualizer: 55, loudness: 35, reverb: 'hall' },
  { id: 'acoustic', label: 'Acoustic', gains: [2, 1, 1, 1, 0, 0, 1, 2, 2, 2], bassBoost: 10, virtualizer: 25, loudness: 15, reverb: 'mediumRoom' },
];

export const DEFAULT_EQUALIZER: EqualizerSettings = {
  enabled: false,
  preset: 'flat',
  gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  bassBoost: 0,
  virtualizer: 0,
  loudness: 0,
  reverb: 'off',
  output: 'auto',
  bypass: false,
  customPresets: [],
  outputPresets: {},
  autoHeadroom: true,
};

export function clampGain(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(-EQ_GAIN_LIMIT, Math.min(EQ_GAIN_LIMIT, Math.round(value)));
}

function clampPercent(value: unknown): number {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.max(0, Math.min(100, Math.round(number)));
}

function normalizeReverb(value: unknown): ReverbPreset {
  return typeof value === 'string' && (EQ_REVERB_PRESETS as readonly string[]).includes(value)
    ? value as ReverbPreset
    : 'off';
}

function normalizeOutput(value: unknown): OutputProfile {
  return typeof value === 'string' && (EQ_OUTPUT_PROFILES as readonly string[]).includes(value)
    ? value as OutputProfile
    : 'auto';
}

export function normalizeGains(values: unknown): number[] {
  const list = Array.isArray(values) ? values : [];
  if (list.length !== EQ_FREQUENCIES.length) {
    // Five-band OG builds and short hand-edited curves map by nearest centre.
    return EQ_FREQUENCIES.map((frequency) => {
      let nearest = 0;
      let bestDistance = Number.POSITIVE_INFINITY;
      LEGACY_EQ_FREQUENCIES.forEach((legacy, index) => {
        const distance = Math.abs(Math.log(frequency / legacy));
        if (distance < bestDistance) {
          bestDistance = distance;
          nearest = index;
        }
      });
      return clampGain(Number(list[nearest] ?? 0));
    });
  }
  return EQ_FREQUENCIES.map((_, index) => clampGain(Number(list[index] ?? 0)));
}

function normalizeCustomPresets(value: unknown): CustomEqualizerPreset[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') return [];
    const record = entry as Partial<CustomEqualizerPreset>;
    if (typeof record.id !== 'string' || typeof record.label !== 'string' || !record.label.trim()) return [];
    return [{
      id: record.id,
      label: record.label.trim().slice(0, 24),
      gains: normalizeGains(record.gains),
      bassBoost: clampPercent(record.bassBoost),
      virtualizer: clampPercent(record.virtualizer),
      loudness: clampPercent(record.loudness),
      reverb: normalizeReverb(record.reverb),
    }];
  }).slice(0, 12);
}

function normalizeOutputPresets(
  value: unknown,
  customPresets: CustomEqualizerPreset[],
): Partial<Record<OutputProfile, string>> {
  if (!value || typeof value !== 'object') return {};
  const record = value as Record<string, unknown>;
  const result: Partial<Record<OutputProfile, string>> = {};
  for (const profile of EQ_OUTPUT_PROFILES) {
    const id = record[profile];
    if (typeof id !== 'string') continue;
    if (isPresetId(id) || customPresets.some((preset) => preset.id === id)) result[profile] = id;
  }
  return result;
}

/** Older builds and hand-edited settings still load as a usable sound studio. */
export function normalizeEqualizerSettings(value: unknown): EqualizerSettings {
  if (!value || typeof value !== 'object') return DEFAULT_EQUALIZER;
  const record = value as Partial<EqualizerSettings>;
  const preset = typeof record.preset === 'string'
    && (isPresetId(record.preset) || record.preset === EQ_PRESET_CUSTOM)
    ? record.preset
    : EQ_PRESET_CUSTOM;
  const base = EQ_PRESETS.find((presetOption) => presetOption.id === preset) ?? DEFAULT_EQUALIZER;
  const customPresets = normalizeCustomPresets(record.customPresets);
  return {
    enabled: record.enabled === true,
    preset,
    gains: normalizeGains(record.gains ?? base.gains),
    bassBoost: clampPercent(record.bassBoost ?? base.bassBoost),
    virtualizer: clampPercent(record.virtualizer ?? base.virtualizer),
    loudness: clampPercent(record.loudness ?? base.loudness),
    reverb: normalizeReverb(record.reverb ?? base.reverb),
    output: normalizeOutput(record.output),
    bypass: record.bypass === true,
    customPresets,
    outputPresets: normalizeOutputPresets(record.outputPresets, customPresets),
    autoHeadroom: record.autoHeadroom !== false,
  };
}

/** Native output events use the same names as the manual profile chips. */
export function normalizeOutputProfile(value: unknown): OutputProfile {
  return normalizeOutput(value);
}

export function isPresetId(id: string): boolean {
  return EQ_PRESETS.some((preset) => preset.id === id);
}

export function presetGains(id: string): number[] {
  return [...(EQ_PRESETS.find((preset) => preset.id === id)?.gains ?? DEFAULT_EQUALIZER.gains)];
}

export function withPreset(settings: EqualizerSettings, id: string): EqualizerSettings {
  const preset = EQ_PRESETS.find((entry) => entry.id === id);
  if (!preset) return settings;
  return {
    ...settings,
    preset: id,
    gains: [...preset.gains],
    bassBoost: preset.bassBoost,
    virtualizer: preset.virtualizer,
    loudness: preset.loudness,
    reverb: preset.reverb,
    bypass: false,
  };
}

export function withBand(settings: EqualizerSettings, band: number, gain: number): EqualizerSettings {
  if (band < 0 || band >= EQ_FREQUENCIES.length) return settings;
  const gains = [...settings.gains];
  gains[band] = clampGain(gain);
  return { ...settings, preset: EQ_PRESET_CUSTOM, gains, bypass: false };
}

export function withBands(settings: EqualizerSettings, gains: number[]): EqualizerSettings {
  return { ...settings, preset: EQ_PRESET_CUSTOM, gains: normalizeGains(gains), bypass: false };
}

export function withEffect(
  settings: EqualizerSettings,
  effect: 'bassBoost' | 'virtualizer' | 'loudness',
  value: number,
): EqualizerSettings {
  return { ...settings, [effect]: clampPercent(value), preset: EQ_PRESET_CUSTOM, bypass: false };
}

export function withReverb(settings: EqualizerSettings, reverb: ReverbPreset): EqualizerSettings {
  return { ...settings, reverb, preset: EQ_PRESET_CUSTOM, bypass: false };
}

export function withOutput(settings: EqualizerSettings, output: OutputProfile): EqualizerSettings {
  const next = { ...settings, output };
  const remembered = settings.outputPresets?.[output];
  if (!remembered) return next;
  const preset = [...EQ_PRESETS, ...settings.customPresets].find((entry) => entry.id === remembered);
  if (!preset) return next;
  return {
    ...next,
    preset: preset.id,
    gains: [...preset.gains],
    bassBoost: preset.bassBoost,
    virtualizer: preset.virtualizer,
    loudness: preset.loudness,
    reverb: preset.reverb,
    bypass: false,
  };
}

export function withBypass(settings: EqualizerSettings, bypass: boolean): EqualizerSettings {
  return { ...settings, bypass };
}

export function upsertCustomPreset(settings: EqualizerSettings, preset: CustomEqualizerPreset): EqualizerSettings {
  const label = preset.label.trim().slice(0, 24);
  if (!preset.id.trim() || !label) return settings;
  const entry: CustomEqualizerPreset = {
    ...preset,
    label,
    gains: normalizeGains(preset.gains),
    bassBoost: clampPercent(preset.bassBoost),
    virtualizer: clampPercent(preset.virtualizer),
    loudness: clampPercent(preset.loudness),
    reverb: normalizeReverb(preset.reverb),
  };
  const customPresets = settings.customPresets.some((item) => item.id === preset.id)
    ? settings.customPresets.map((item) => item.id === preset.id ? entry : item)
    : [...settings.customPresets, entry].slice(-12);
  return { ...settings, customPresets, preset: preset.id };
}

export function applyCustomPreset(settings: EqualizerSettings, id: string): EqualizerSettings {
  const preset = settings.customPresets.find((entry) => entry.id === id);
  if (!preset) return settings;
  return {
    ...settings,
    preset: id,
    gains: [...preset.gains],
    bassBoost: preset.bassBoost,
    virtualizer: preset.virtualizer,
    loudness: preset.loudness,
    reverb: preset.reverb,
    bypass: false,
  };
}

export function removeCustomPreset(settings: EqualizerSettings, id: string): EqualizerSettings {
  const outputPresets = { ...settings.outputPresets };
  for (const profile of EQ_OUTPUT_PROFILES) {
    if (outputPresets[profile] === id) delete outputPresets[profile];
  }
  return {
    ...settings,
    customPresets: settings.customPresets.filter((preset) => preset.id !== id),
    preset: settings.preset === id ? EQ_PRESET_CUSTOM : settings.preset,
    outputPresets,
  };
}

export function rememberOutputPreset(
  settings: EqualizerSettings,
  output: OutputProfile = settings.output,
): EqualizerSettings {
  return {
    ...settings,
    outputPresets: { ...settings.outputPresets, [output]: settings.preset },
  };
}

export function forgetOutputPreset(settings: EqualizerSettings, output: OutputProfile): EqualizerSettings {
  const outputPresets = { ...settings.outputPresets };
  delete outputPresets[output];
  return { ...settings, outputPresets };
}

export function markCustom(settings: EqualizerSettings): EqualizerSettings {
  return { ...settings, preset: EQ_PRESET_CUSTOM, bypass: false };
}

export function bandLabel(hz: number): string {
  return hz >= 1000 ? `${hz / 1000}k` : String(hz);
}

const OUTPUT_TRIMS: Record<OutputProfile, number[]> = {
  auto: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  headphones: [-2, -1, -1, 0, 0, 0, 0, 1, 2, 2],
  speaker: [3, 2, 2, 1, 0, 0, -1, -1, -2, -2],
  bluetooth: [4, 3, 2, 1, 0, 0, 0, 1, 2, 2],
};

/** Output profile trims are applied on top of the user curve before playback. */
export function effectiveGains(settings: EqualizerSettings): number[] {
  const trim = OUTPUT_TRIMS[settings.output] ?? OUTPUT_TRIMS.auto;
  return settings.gains.map((gain, index) => clampGain(gain + (trim[index] ?? 0)));
}

/** Conservative estimate of the loudest boost a sound can produce. */
export function peakBoostDb(settings: EqualizerSettings): number {
  const bandPeak = Math.max(0, ...effectiveGains(settings));
  const bass = Math.max(0, settings.bassBoost * 0.18);
  const loudness = 20 * Math.log10(1 + Math.max(0, settings.loudness) / 200);
  // Web uses a small high-shelf lift to approximate the Android virtualizer.
  const space = Math.max(0, settings.virtualizer) / 25;
  return Math.round((bandPeak + bass + loudness + space) * 10) / 10;
}

/** dB of output trim needed to keep a boosted curve from clipping. */
export function headroomDb(settings: EqualizerSettings): number {
  if (!settings.autoHeadroom) return 0;
  return Math.min(12, Math.ceil(peakBoostDb(settings)));
}

export type ClippingRisk = 'low' | 'medium' | 'high';

export function clippingRisk(settings: EqualizerSettings): ClippingRisk {
  const peak = peakBoostDb(settings);
  if (!settings.enabled || settings.bypass || peak < 6) return 'low';
  return peak < 10 ? 'medium' : 'high';
}

export interface EqualizerEngineSettings {
  enabled: boolean;
  gains: number[];
  bassBoost: number;
  virtualizer: number;
  loudness: number;
  reverb: ReverbPreset;
  output: OutputProfile;
  headroomDb: number;
}

export function engineSettings(settings: EqualizerSettings): EqualizerEngineSettings {
  const on = settings.enabled && !settings.bypass;
  return {
    enabled: on,
    gains: effectiveGains(settings),
    bassBoost: settings.bassBoost,
    virtualizer: settings.virtualizer,
    loudness: settings.loudness,
    reverb: settings.reverb,
    output: settings.output,
    headroomDb: on ? headroomDb(settings) : 0,
  };
}

/** A short read-out for the menu row. */
export function describeEqualizer(settings: EqualizerSettings): string {
  if (!settings.enabled) return 'Off';
  if (settings.bypass) return 'Bypassed';
  if (settings.preset === EQ_PRESET_CUSTOM) return 'Custom';
  const preset = [...EQ_PRESETS, ...settings.customPresets].find((entry) => entry.id === settings.preset);
  return preset?.label ?? 'Custom';
}
