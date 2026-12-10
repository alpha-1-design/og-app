import { describe, expect, it } from 'vitest';
import {
  applyCustomPreset,
  bandLabel,
  clippingRisk,
  DEFAULT_EQUALIZER,
  describeEqualizer,
  effectiveGains,
  headroomDb,
  engineSettings,
  forgetOutputPreset,
  markCustom,
  normalizeEqualizerSettings,
  presetGains,
  removeCustomPreset,
  rememberOutputPreset,
  upsertCustomPreset,
  withBand,
  withBypass,
  withEffect,
  withOutput,
  withPreset,
  withReverb,
} from '../equalizer';

describe('equalizer', () => {
  it('falls back to a flat, disabled curve for junk settings', () => {
    expect(normalizeEqualizerSettings(null)).toEqual(DEFAULT_EQUALIZER);
    expect(normalizeEqualizerSettings('rock')).toEqual(DEFAULT_EQUALIZER);
  });

  it('clamps saved gains to the supported range and keeps ten bands', () => {
    const settings = normalizeEqualizerSettings({
      enabled: true,
      preset: 'rock',
      gains: [40, -40, 3, 0, 0, 0, 0, 0, 0, 0],
    });
    expect(settings.enabled).toBe(true);
    expect(settings.gains).toEqual([12, -12, 3, 0, 0, 0, 0, 0, 0, 0]);
  });

  it('applies a preset and marks slider changes as custom', () => {
    const rock = withPreset(DEFAULT_EQUALIZER, 'rock');
    expect(rock.gains).toEqual(presetGains('rock'));
    expect(rock.preset).toBe('rock');
    const custom = withBand(rock, 2, 7.4);
    expect(custom.preset).toBe('custom');
    expect(custom.gains[2]).toBe(7);
  });

  it('ignores bands outside the ten-band curve', () => {
    expect(withBand(DEFAULT_EQUALIZER, 10, 5)).toEqual(DEFAULT_EQUALIZER);
  });

  it('describes the menu label', () => {
    expect(describeEqualizer(DEFAULT_EQUALIZER)).toBe('Off');
    expect(describeEqualizer({ ...withPreset(DEFAULT_EQUALIZER, 'rock'), enabled: true })).toBe('Rock');
    expect(describeEqualizer(normalizeEqualizerSettings({
      enabled: true,
      preset: 'custom',
      gains: [1, -2, 0, 3, 4, 0, 0, 0, 0, 0],
    }))).toBe('Custom');
    expect(bandLabel(16000)).toBe('16k');
  });

  it('migrates five-band settings onto the ten-band curve', () => {
    const settings = normalizeEqualizerSettings({ enabled: true, preset: 'rock', gains: [5, 3, -1, 3, 5] });
    expect(settings.gains).toEqual([5, 5, 3, 3, -1, -1, 3, 3, 5, 5]);
    expect(settings.bassBoost).toBe(40);
    expect(settings.virtualizer).toBe(20);
    expect(settings.reverb).toBe('off');
    expect(settings.output).toBe('auto');
    expect(settings.bypass).toBe(false);
    expect(settings.customPresets).toEqual([]);
  });

  it('clamps effects and maps output profiles onto the curve', () => {
    const boosted = withEffect(DEFAULT_EQUALIZER, 'bassBoost', 250);
    expect(boosted.bassBoost).toBe(100);
    expect(boosted.preset).toBe('custom');
    expect(effectiveGains(withOutput(DEFAULT_EQUALIZER, 'bluetooth'))).toEqual([4, 3, 2, 1, 0, 0, 0, 1, 2, 2]);
    expect(effectiveGains(withOutput(DEFAULT_EQUALIZER, 'speaker'))).toEqual([3, 2, 2, 1, 0, 0, -1, -1, -2, -2]);
  });

  it('keeps settings while A/B bypass disables the engine', () => {
    const enabled = { ...withPreset(DEFAULT_EQUALIZER, 'rock'), enabled: true };
    const bypassed = withBypass(enabled, true);
    expect(bypassed.gains).toEqual(enabled.gains);
    expect(engineSettings(bypassed).enabled).toBe(false);
    expect(describeEqualizer(bypassed)).toBe('Bypassed');
    expect(engineSettings(enabled).enabled).toBe(true);
  });

  it('saves, applies and removes custom presets', () => {
    const gains = [6, 4, 3, 2, 0, 0, 1, 2, 3, 4];
    const saved = upsertCustomPreset(DEFAULT_EQUALIZER, {
      id: 'custom-one',
      label: 'My sound',
      gains,
      bassBoost: 80,
      virtualizer: 40,
      loudness: 20,
      reverb: 'smallRoom',
    });
    expect(saved.customPresets).toHaveLength(1);
    expect(saved.preset).toBe('custom-one');
    const applied = applyCustomPreset(withPreset(saved, 'flat'), 'custom-one');
    expect(applied.gains).toEqual(gains);
    expect(applied.reverb).toBe('smallRoom');
    const changed = withEffect(applied, 'virtualizer', 10);
    expect(changed.preset).toBe('custom');
    expect(removeCustomPreset(changed, 'custom-one').customPresets).toEqual([]);
    expect(withReverb(DEFAULT_EQUALIZER, 'hall').reverb).toBe('hall');
  });

  it('marks the current curve as custom', () => {
    const custom = markCustom(withPreset(DEFAULT_EQUALIZER, 'rock'));
    expect(custom.preset).toBe('custom');
    expect(custom.gains).toEqual(presetGains('rock'));
  });

  it('remembers and restores a sound for each output', () => {
    const bassForHeadphones = rememberOutputPreset(withPreset(DEFAULT_EQUALIZER, 'bass'), 'headphones');
    expect(bassForHeadphones.outputPresets.headphones).toBe('bass');

    const switched = withOutput(withPreset(bassForHeadphones, 'flat'), 'headphones');
    expect(switched.preset).toBe('bass');
    expect(switched.gains).toEqual(presetGains('bass'));

    const cleared = withPreset(forgetOutputPreset(bassForHeadphones, 'headphones'), 'flat');
    expect(withOutput(cleared, 'headphones').preset).toBe('flat');
  });

  it('estimates clipping risk and applies auto headroom only when enabled', () => {
    const flat = { ...DEFAULT_EQUALIZER, enabled: true };
    expect(clippingRisk(flat)).toBe('low');
    expect(headroomDb(flat)).toBe(0);

    const loud = withPreset({ ...DEFAULT_EQUALIZER, enabled: true }, 'bass');
    expect(clippingRisk(loud)).toBe('high');
    expect(headroomDb(loud)).toBeGreaterThan(0);
    expect(engineSettings(loud).headroomDb).toBe(headroomDb(loud));

    const unguarded = { ...loud, autoHeadroom: false };
    expect(headroomDb(unguarded)).toBe(0);
    expect(engineSettings(unguarded).headroomDb).toBe(0);
  });
});
