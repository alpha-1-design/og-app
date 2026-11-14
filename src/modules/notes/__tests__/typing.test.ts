import { describe, expect, it } from 'vitest';
import { deleteAt, insertKey, isSentenceStart, moveByChar } from '../typing';

describe('insertKey', () => {
  it('inserts characters at the caret', () => {
    expect(insertKey('hello world', 5, 'X')).toEqual({ text: 'helloX world', caret: 6 });
  });

  it('capitalizes the first letter of a sentence', () => {
    expect(insertKey('Hello. ', 7, 'h').text).toBe('Hello. H');
    expect(isSentenceStart('Hello. ', 7)).toBe(true);
    expect(isSentenceStart('Hello there', 6)).toBe(false);
  });

  it('can disable sentence capitalization', () => {
    expect(insertKey('Hello. ', 7, 'h', { sentenceCase: false }).text).toBe('Hello. h');
  });

  it('turns a second trailing space into ". "', () => {
    expect(insertKey('Done ', 5, ' ')).toEqual({ text: 'Done. ', caret: 6 });
    expect(insertKey('word', 4, ' ')).toEqual({ text: 'word ', caret: 5 });
    expect(insertKey('Two  ', 4, ' ')).toEqual({ text: 'Two.  ', caret: 5 });
  });
});

describe('deleteAt and moveByChar', () => {
  it('deletes the character before the caret', () => {
    expect(deleteAt('abc', 2)).toEqual({ text: 'ac', caret: 1 });
    expect(deleteAt('abc', 0)).toEqual({ text: 'abc', caret: 0 });
  });

  it('clamps caret movement to the text bounds', () => {
    expect(moveByChar('abc', 0, -5)).toBe(0);
    expect(moveByChar('abc', 3, 5)).toBe(3);
    expect(moveByChar('abc', 1, 1)).toBe(2);
  });
});
