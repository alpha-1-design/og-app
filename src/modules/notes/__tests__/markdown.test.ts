import { describe, expect, it } from 'vitest';
import { parseBlocks, parseInline, splitSentences } from '../markdown';

describe('parseBlocks', () => {
  it('parses headings, paragraphs and rules', () => {
    const blocks = parseBlocks('# Title\n\nBody text\n\n---\n\n## Sub');
    expect(blocks.map((block) => block.type)).toEqual(['heading', 'paragraph', 'hr', 'heading']);
    expect(blocks[0]).toMatchObject({ type: 'heading', level: 1, text: 'Title', line: 0 });
    expect(blocks[1]).toMatchObject({ type: 'paragraph', text: 'Body text', line: 2 });
  });

  it('parses fenced code with a language', () => {
    const blocks = parseBlocks('```ts\nconst a = 1;\n```');
    expect(blocks[0]).toMatchObject({ type: 'code', lang: 'ts', text: 'const a = 1;' });
  });

  it('parses quotes', () => {
    const blocks = parseBlocks('> quoted\n> more');
    expect(blocks[0]).toMatchObject({ type: 'quote', text: 'quoted\nmore' });
  });

  it('parses lists, tasks and indentation', () => {
    const blocks = parseBlocks('- one\n- [ ] two\n  - nested\n1. first');
    const list = blocks[0];
    expect(list.type).toBe('list');
    if (list.type !== 'list') throw new Error('expected list');
    expect(list.ordered).toBe(false);
    expect(list.items[1]).toMatchObject({ text: 'two', task: 'todo', indent: 0 });
    expect(list.items[2]).toMatchObject({ text: 'nested', indent: 1 });
    expect(blocks[1]).toMatchObject({ type: 'list', ordered: true });
  });

  it('parses tables', () => {
    const blocks = parseBlocks('| A | B |\n| --- | --- |\n| 1 | 2 |');
    expect(blocks[0]).toMatchObject({
      type: 'table',
      header: ['A', 'B'],
      rows: [['1', '2']],
    });
  });

  it('keeps line numbers for task toggling', () => {
    const blocks = parseBlocks('intro\n\n- [ ] task');
    const list = blocks[1];
    if (list.type !== 'list') throw new Error('expected list');
    expect(list.items[0].line).toBe(2);
  });
});

describe('parseInline', () => {
  it('parses emphasis, code, strike and links', () => {
    const tokens = parseInline('**bold** _italic_ `code` ~~gone~~ [text](https://x)');
    expect(tokens).toEqual([
      { kind: 'bold', text: 'bold' },
      { kind: 'text', text: ' ' },
      { kind: 'italic', text: 'italic' },
      { kind: 'text', text: ' ' },
      { kind: 'code', text: 'code' },
      { kind: 'text', text: ' ' },
      { kind: 'strike', text: 'gone' },
      { kind: 'text', text: ' ' },
      { kind: 'link', text: 'text', href: 'https://x' },
    ]);
  });

  it('parses wikilinks, tags and bare urls', () => {
    const tokens = parseInline('[[Other note]] #work/og https://example.com');
    expect(tokens).toContainEqual({ kind: 'wiki', text: '[[Other note]]', href: 'Other note' });
    expect(tokens).toContainEqual({ kind: 'tag', text: '#work/og', href: 'work/og' });
    expect(tokens.some((token) => token.kind === 'url')).toBe(true);
  });

  it('does not treat a hash inside a word as a tag', () => {
    expect(parseInline('abc#def').some((token) => token.kind === 'tag')).toBe(false);
  });
});

describe('splitSentences', () => {
  it('splits on sentence punctuation', () => {
    const sentences = splitSentences('One two. Three!');
    expect(sentences.map((sentence) => sentence.text)).toEqual(['One two.', ' Three!']);
  });
});
