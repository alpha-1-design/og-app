import { describe, expect, it } from 'vitest';
import { diffLines } from '../documentCompare';

describe('diffLines', () => {
  it('returns everything unchanged for identical input', () => {
    expect(diffLines('a\nb', 'a\nb')).toEqual([
      { type: 'same', text: 'a' },
      { type: 'same', text: 'b' },
    ]);
  });

  it('marks inserted and removed lines', () => {
    const diff = diffLines('one\ntwo\nthree', 'one\nTWO\nthree\nfour');
    expect(diff).toEqual([
      { type: 'same', text: 'one' },
      { type: 'removed', text: 'two' },
      { type: 'added', text: 'TWO' },
      { type: 'same', text: 'three' },
      { type: 'added', text: 'four' },
    ]);
  });

  it('handles empty sides', () => {
    expect(diffLines('', 'x')).toEqual([{ type: 'added', text: 'x' }]);
    expect(diffLines('x', '')).toEqual([{ type: 'removed', text: 'x' }]);
  });
});