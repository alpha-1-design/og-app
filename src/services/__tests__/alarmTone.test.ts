import { describe, expect, it } from 'vitest';
import {
  ALARM_ESCALATION_MS,
  ALARM_SWELL_OFF_MS,
  ALARM_SWELL_ON_MS,
  normalizeAlarmSound,
  patternGain,
  snoozeAt,
  volumeSteps,
} from '../alarmTone';

describe('volumeSteps', () => {
  it('starts silent, reaches max at the escalation window, and clamps outside it', () => {
    expect(volumeSteps(0)).toBe(0);
    expect(volumeSteps(-500)).toBe(0);
    expect(volumeSteps(ALARM_ESCALATION_MS)).toBe(1);
    expect(volumeSteps(ALARM_ESCALATION_MS * 2)).toBe(1);
    expect(volumeSteps(Number.NaN)).toBe(0);
    expect(volumeSteps(Number.POSITIVE_INFINITY)).toBe(1);
  });

  it('rises in visible steps', () => {
    const first = volumeSteps(ALARM_ESCALATION_MS * 0.05);
    const second = volumeSteps(ALARM_ESCALATION_MS * 0.15);
    expect(first).toBeLessThan(second);
    expect(second).toBeGreaterThan(0);
    expect(volumeSteps(ALARM_ESCALATION_MS * 0.99)).toBe(1);
  });
});

describe('patternGain', () => {
  it('holds full gain while escalating', () => {
    expect(patternGain(0)).toBe(1);
    expect(patternGain(ALARM_ESCALATION_MS - 1)).toBe(1);
  });

  it('swells on for two seconds then off for one after escalation', () => {
    const start = ALARM_ESCALATION_MS;
    expect(patternGain(start)).toBe(1);
    expect(patternGain(start + ALARM_SWELL_ON_MS - 1)).toBe(1);
    expect(patternGain(start + ALARM_SWELL_ON_MS)).toBe(0.5);
    expect(patternGain(start + ALARM_SWELL_ON_MS + ALARM_SWELL_OFF_MS - 1)).toBe(0.5);
    expect(patternGain(start + ALARM_SWELL_ON_MS + ALARM_SWELL_OFF_MS)).toBe(1);
  });
});

describe('snoozeAt', () => {
  it('adds minutes to a timestamp or date', () => {
    expect(snoozeAt(1_000, 10)).toBe(1_000 + 10 * 60_000);
    expect(snoozeAt(new Date(2_000), 10)).toBe(2_000 + 10 * 60_000);
  });
});

describe('normalizeAlarmSound', () => {
  it('trims usable values and rejects everything else', () => {
    expect(normalizeAlarmSound('  content://media/audio/7  ')).toBe('content://media/audio/7');
    expect(normalizeAlarmSound('none')).toBe('none');
    expect(normalizeAlarmSound('   ')).toBeUndefined();
    expect(normalizeAlarmSound('')).toBeUndefined();
    expect(normalizeAlarmSound(null)).toBeUndefined();
    expect(normalizeAlarmSound(42)).toBeUndefined();
  });
});
