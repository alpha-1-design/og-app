import { describe, expect, it } from 'vitest';
import { clampPortion } from '../alarmPreview';

describe('clampPortion', () => {
  it('keeps the portion inside the track with start <= end', () => {
    expect(clampPortion(5, 12, 30)).toEqual({ start: 5, end: 12 });
    expect(clampPortion(-2, 999, 30)).toEqual({ start: 0, end: 30 });
    expect(clampPortion(12, 5, 30)).toEqual({ start: 12, end: 12 });
    expect(clampPortion(31, 40, 30)).toEqual({ start: 30, end: 30 });
  });

  it('collapses to zero for unknown or malformed durations', () => {
    expect(clampPortion(5, 12, 0)).toEqual({ start: 0, end: 0 });
    expect(clampPortion(Number.NaN, Number.NaN, 30)).toEqual({ start: 0, end: 0 });
    expect(clampPortion(Number.NaN, 10, Number.NaN)).toEqual({ start: 0, end: 0 });
  });

  it('rounds to two decimals', () => {
    expect(clampPortion(1.234, 8.987, 30)).toEqual({ start: 1.23, end: 8.99 });
  });
});
