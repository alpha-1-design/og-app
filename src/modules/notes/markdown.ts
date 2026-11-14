export interface ListItem {
  text: string;
  task: 'todo' | 'done' | null;
  indent: number;
  line: number;
}

export type Block =
  | { type: 'heading'; level: number; text: string; line: number; lineCount: number }
  | { type: 'paragraph'; text: string; line: number; lineCount: number }
  | { type: 'code'; lang: string; text: string; line: number; lineCount: number }
  | { type: 'quote'; text: string; line: number; lineCount: number }
  | { type: 'hr'; line: number; lineCount: number }
  | { type: 'list'; ordered: boolean; items: ListItem[]; line: number; lineCount: number }
  | { type: 'table'; header: string[]; rows: string[][]; line: number; lineCount: number };

export const HEADING_RE = /^(#{1,6})\s+(.*)$/;
export const HR_RE = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/;
export const QUOTE_RE = /^\s*>\s?(.*)$/;
export const LIST_RE = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
export const TASK_RE = /^\[([ xX])\]\s+(.*)$/;
export const FENCE_RE = /^\s*```\s*([\w+-]*)\s*$/;
export const TABLE_SEP_RE = /^\s*\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)+\|?\s*$/;

function isBlockStart(lines: string[], index: number): boolean {
  const line = lines[index];
  if (!line.trim()) return false;
  if (FENCE_RE.test(line) || HEADING_RE.test(line) || HR_RE.test(line) || QUOTE_RE.test(line)) return true;
  if (LIST_RE.test(line)) return true;
  return line.includes('|') && TABLE_SEP_RE.test(lines[index + 1] ?? '');
}

export function parseBlocks(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const blocks: Block[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i += 1;
      continue;
    }

    const fence = line.match(FENCE_RE);
    if (fence) {
      const start = i;
      const body: string[] = [];
      i += 1;
      while (i < lines.length && !FENCE_RE.test(lines[i])) {
        body.push(lines[i]);
        i += 1;
      }
      i += 1;
      blocks.push({ type: 'code', lang: fence[1], text: body.join('\n'), line: start, lineCount: body.length + 2 });
      continue;
    }

    const heading = line.match(HEADING_RE);
    if (heading) {
      blocks.push({ type: 'heading', level: heading[1].length, text: heading[2].trim(), line: i, lineCount: 1 });
      i += 1;
      continue;
    }

    if (HR_RE.test(line)) {
      blocks.push({ type: 'hr', line: i, lineCount: 1 });
      i += 1;
      continue;
    }

    if (line.includes('|') && TABLE_SEP_RE.test(lines[i + 1] ?? '')) {
      const start = i;
      const parseRow = (row: string) =>
        row.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => cell.trim());
      const header = parseRow(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
        rows.push(parseRow(lines[i]));
        i += 1;
      }
      blocks.push({ type: 'table', header, rows, line: start, lineCount: i - start });
      continue;
    }

    if (QUOTE_RE.test(line)) {
      const start = i;
      const body: string[] = [];
      while (i < lines.length && QUOTE_RE.test(lines[i])) {
        body.push(QUOTE_RE.exec(lines[i])![1]);
        i += 1;
      }
      blocks.push({ type: 'quote', text: body.join('\n'), line: start, lineCount: body.length });
      continue;
    }

    if (LIST_RE.test(line)) {
      const start = i;
      const items: ListItem[] = [];
      let ordered = false;
      while (i < lines.length) {
        const match = lines[i].match(LIST_RE);
        if (!match) break;
        const itemOrdered = /\d/.test(match[2]);
        if (items.length > 0 && itemOrdered !== ordered) break;
        if (items.length === 0) ordered = itemOrdered;
        let text = match[3];
        let task: ListItem['task'] = null;
        const taskMatch = text.match(TASK_RE);
        if (taskMatch) {
          task = taskMatch[1] === ' ' ? 'todo' : 'done';
          text = taskMatch[2];
        }
        items.push({
          text,
          task,
          indent: Math.floor(match[1].replace(/\t/g, '  ').length / 2),
          line: i,
        });
        i += 1;
      }
      blocks.push({ type: 'list', ordered, items, line: start, lineCount: i - start });
      continue;
    }

    const start = i;
    const body: string[] = [];
    while (i < lines.length && lines[i].trim() && !isBlockStart(lines, i)) {
      body.push(lines[i]);
      i += 1;
    }
    blocks.push({ type: 'paragraph', text: body.join('\n'), line: start, lineCount: body.length });
  }

  return blocks;
}

export type InlineKind = 'text' | 'bold' | 'italic' | 'strike' | 'code' | 'link' | 'wiki' | 'tag' | 'url';

export interface InlineToken {
  kind: InlineKind;
  text: string;
  href?: string;
}

interface InlinePattern {
  kind: InlineKind;
  re: RegExp;
}

const STICKY = 'y';
const INLINE_PATTERNS: InlinePattern[] = [
  { kind: 'code', re: new RegExp(`\`([^\`\\n]+)\``, STICKY) },
  { kind: 'bold', re: new RegExp(`\\*\\*([^*\\n]+)\\*\\*`, STICKY) },
  { kind: 'bold', re: new RegExp(`__([^_\\n]+)__`, STICKY) },
  { kind: 'strike', re: new RegExp(`~~([^~\\n]+)~~`, STICKY) },
  { kind: 'italic', re: new RegExp(`\\*([^*\\n]+)\\*`, STICKY) },
  { kind: 'italic', re: new RegExp(`_([^_\\n]+)_`, STICKY) },
  { kind: 'wiki', re: new RegExp(`\\[\\[([^\\]\\n]+)\\]\\]`, STICKY) },
  { kind: 'link', re: new RegExp(`\\[([^\\]\\n]+)\\]\\(([^)\\n]+)\\)`, STICKY) },
  { kind: 'tag', re: new RegExp(`#([A-Za-z][\\w/-]*)`, STICKY) },
  { kind: 'url', re: new RegExp(`https?:\\/\\/[^\\s<>()"']+`, STICKY) },
];

export function parseInline(text: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  let plain = '';
  let i = 0;

  const flush = () => {
    if (plain) {
      tokens.push({ kind: 'text', text: plain });
      plain = '';
    }
  };

  while (i < text.length) {
    let matched = false;
    for (const pattern of INLINE_PATTERNS) {
      pattern.re.lastIndex = i;
      const match = pattern.re.exec(text);
      if (!match) continue;
      if (pattern.kind === 'tag') {
        const previous = text[i - 1];
        if (previous !== undefined && !/[\s(]/.test(previous)) continue;
        flush();
        tokens.push({ kind: 'tag', text: match[0], href: match[1] });
      } else if (pattern.kind === 'link') {
        flush();
        tokens.push({ kind: 'link', text: match[1], href: match[2] });
      } else if (pattern.kind === 'wiki') {
        flush();
        tokens.push({ kind: 'wiki', text: match[0], href: match[1] });
      } else {
        flush();
        tokens.push({ kind: pattern.kind, text: match[1] ?? match[0] });
      }
      i += match[0].length;
      matched = true;
      break;
    }
    if (!matched) {
      plain += text[i];
      i += 1;
    }
  }

  flush();
  return tokens;
}

export function blockContainsLine(block: Block, line: number): boolean {
  return line >= block.line && line < block.line + block.lineCount;
}

export interface Sentence {
  start: number;
  end: number;
  text: string;
}

export function splitSentences(text: string): Sentence[] {
  const sentences: Sentence[] = [];
  const re = /[^.!?]+[.!?]+["')\]]*|[^.!?]+$/g;
  for (const match of text.matchAll(re)) {
    sentences.push({ start: match.index, end: match.index + match[0].length, text: match[0] });
  }
  return sentences;
}
