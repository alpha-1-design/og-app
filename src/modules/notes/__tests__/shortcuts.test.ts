import { describe, expect, it } from 'vitest';
import {
  applyBlockType,
  autoPair,
  backspaceKey,
  enterKey,
  slashQueryAt,
  spaceShortcut,
  tabKey,
  wrapSelection,
  type TextState,
} from '../shortcuts';

const state = (text: string, start: number, end = start): TextState => ({ text, start, end });

describe('spaceShortcut', () => {
  it('turns leading markers into blocks', () => {
    expect(spaceShortcut(state('#', 1))?.text).toBe('# ');
    expect(spaceShortcut(state('##', 2))?.text).toBe('## ');
    expect(spaceShortcut(state('-', 1))?.text).toBe('- ');
    expect(spaceShortcut(state('1.', 2))?.text).toBe('1. ');
    expect(spaceShortcut(state('[]', 2))?.text).toBe('- [ ] ');
    expect(spaceShortcut(state('>', 1))?.text).toBe('> ');
    expect(spaceShortcut(state('```', 3))?.text).toBe('```\n\n```');
    expect(spaceShortcut(state('---', 3))?.text).toBe('---');
  });

  it('leaves normal text alone', () => {
    expect(spaceShortcut(state('hello', 5))).toBeNull();
    expect(spaceShortcut(state('#', 0))).toBeNull();
  });
});

describe('enterKey', () => {
  it('continues bullets and increments ordered items', () => {
    expect(enterKey(state('- item', 6))?.text).toBe('- item\n- ');
    expect(enterKey(state('1. item', 7))?.text).toBe('1. item\n2. ');
    expect(enterKey(state('- [ ] item', 10))?.text).toBe('- [ ] item\n- [ ] ');
  });

  it('exits an empty item instead of adding a blank line', () => {
    expect(enterKey(state('- ', 2))?.text).toBe('');
    expect(enterKey(state('> ', 2))?.text).toBe('');
  });

  it('continues quotes', () => {
    expect(enterKey(state('> quoted', 8))?.text).toBe('> quoted\n> ');
  });

  it('returns null for plain paragraphs', () => {
    expect(enterKey(state('plain', 5))).toBeNull();
  });
});

describe('autoPair', () => {
  it('pairs markers around the caret', () => {
    const edit = autoPair(state('text ', 5), '*');
    expect(edit?.text).toBe('text ****');
    expect(edit?.start).toBe(7);
  });

  it('skips a closing marker instead of doubling', () => {
    expect(autoPair(state('**', 1), '*')).toEqual({ text: '**', start: 2, end: 2 });
  });

  it('wraps a selection', () => {
    expect(autoPair(state('a bold b', 2, 6), '*')?.text).toBe('a **bold** b');
  });

  it('ignores word-adjacent pairs', () => {
    expect(autoPair(state('word', 3), '`')).toBeNull();
  });
});

describe('tab and backspace', () => {
  it('indents and outdents lines', () => {
    const indented = tabKey(state('- item', 6));
    expect(indented?.text).toBe('  - item');
    expect(tabKey(indented!, true)?.text).toBe('- item');
  });

  it('clears an empty list marker on backspace', () => {
    expect(backspaceKey(state('- ', 0))?.text).toBe('');
    expect(backspaceKey(state('- item', 4))).toBeNull();
  });
});

describe('applyBlockType', () => {
  it('prefixes headings and bullets', () => {
    expect(applyBlockType(state('title', 5), 'h1').text).toBe('# title');
    expect(applyBlockType(state('item', 4), 'bullet').text).toBe('- item');
    expect(applyBlockType(state('item', 4), 'task').text).toBe('- [ ] item');
    expect(applyBlockType(state('item', 4), 'quote').text).toBe('> item');
  });

  it('inserts a link around the selection', () => {
    const edit = applyBlockType(state('see this', 4, 8), 'link');
    expect(edit.text).toBe('see [this](https://)');
  });
});

describe('wrapSelection', () => {
  it('wraps and unwraps', () => {
    expect(wrapSelection(state('a bold b', 2, 6), '**').text).toBe('a **bold** b');
    expect(wrapSelection(state('a **bold** b', 2, 10), '**').text).toBe('a bold b');
  });
});

describe('slashQueryAt', () => {
  it('detects a slash query at the caret', () => {
    expect(slashQueryAt('/hea', 4)).toBe('hea');
    expect(slashQueryAt('text /hea', 9)).toBe('hea');
    expect(slashQueryAt('no slash', 9)).toBeNull();
  });
});
