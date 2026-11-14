import { describe, expect, it } from 'vitest';
import { frecencyScore, highlight } from '../search/ranking';

const DAY = 86_400_000;

describe('frecencyScore', () => {
  it('decays with a 30-day half-life', () => {
    const now = 1_000_000_000;
    expect(frecencyScore({ count: 2, at: now }, now)).toBe(2);
    expect(frecencyScore({ count: 2, at: now - 30 * DAY }, now)).toBeCloseTo(1);
    expect(frecencyScore({ count: 2, at: now - 60 * DAY }, now)).toBeCloseTo(0.5);
  });
});

describe('highlight', () => {
  it('merges overlapping ranges and is case-insensitive', () => {
    expect(highlight('Chopin Nocturne', ['chopin', 'night'])).toEqual([{ start: 0, end: 6 }]);
    expect(highlight('aaaa', ['aa'])).toEqual([{ start: 0, end: 4 }]);
  });

  it('returns no ranges when nothing matches', () => {
    expect(highlight('hello', ['zzz'])).toEqual([]);
  });
});
