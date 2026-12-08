import { describe, expect, it } from 'vitest';
import {
  bandLabel,
  DEFAULT_EQUALIZER,
  describeEqualizer,
  normalizeEqualizerSettings,
  presetGains,
  withBand,
  withPreset,
} from '../equalizer';

describe('equalizer', () => {
  it('falls back to a flat, disabled curve for junk settings', () => {
    expect(normalizeEqualizerSettings(null)).toEqual(DEFAULT_EQUALIZER);
    expect(normalizeEqualizerSettings('rock')).toEqual(DEFAULT_EQUALIZER);
  });

  it('clamps saved gains to the supported range and keeps five bands', () => {
    const settings = normalizeEqualizerSettings({ enabled: true, preset: 'rock', gains: [40, -40, 3] });
    expect(settings.enabled).toBe(true);
    expect(settings.gains).toEqual([12, -12, 3, 0, 0]);
  });

  it('applies a preset and marks slider changes as custom', () => {
    const rock = withPreset(DEFAULT_EQUALIZER, 'rock');
    expect(rock.gains).toEqual(presetGains('rock'));
    expect(rock.preset).toBe('rock');
    const custom = withBand(rock, 2, 7.4);
    expect(custom.preset).toBe('custom');
    expect(custom.gains[2]).toBe(7);
  });

  it('ignores bands outside the five-band curve', () => {
    expect(withBand(DEFAULT_EQUALIZER, 9, 5)).toEqual(DEFAULT_EQUALIZER);
  });

  it('describes the menu label', () => {
    expect(describeEqualizer(DEFAULT_EQUALIZER)).toBe('Off');
    expect(describeEqualizer({ ...withPreset(DEFAULT_EQUALIZER, 'rock'), enabled: true })).toBe('Rock');
    expect(describeEqualizer({ enabled: true, preset: 'custom', gains: [1, -2, 0, 3, 4] })).toBe('+1/-2/0/+3/+4');
    expect(bandLabel(14000)).toBe('14k');
  });
});
