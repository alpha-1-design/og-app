export interface TextState {
  text: string;
  start: number;
  end: number;
}

export interface TextEdit {
  text: string;
  start: number;
  end: number;
}

export type BlockType =
  | 'h1'
  | 'h2'
  | 'h3'
  | 'bullet'
  | 'numbered'
  | 'task'
  | 'quote'
  | 'code'
  | 'divider'
  | 'table'
  | 'link'
  | 'image';

const LIST_RE = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
const TASK_RE = /^\[([ xX])\]\s+(.*)$/;
const QUOTE_RE = /^(\s*>\s?)(.*)$/;
const HEADING_RE = /^#{1,6}\s+/;

export function lineBounds(text: string, pos: number): { start: number; end: number } {
  const start = text.lastIndexOf('\n', Math.max(0, pos - 1)) + 1;
  const newline = text.indexOf('\n', pos);
  return { start, end: newline === -1 ? text.length : newline };
}

export function replaceRange(
  text: string,
  start: number,
  end: number,
  insert: string,
  caretOffset?: number,
): TextEdit {
  const next = text.slice(0, start) + insert + text.slice(end);
  const caret = caretOffset ?? start + insert.length;
  return { text: next, start: caret, end: caret };
}

function replaceLine(state: TextState, lineStart: number, lineEnd: number, insert: string): TextEdit {
  const next = state.text.slice(0, lineStart) + insert + state.text.slice(lineEnd);
  return { text: next, start: lineStart + insert.length, end: lineStart + insert.length };
}

export function spaceShortcut(state: TextState): TextEdit | null {
  const { start, end } = lineBounds(state.text, state.start);
  if (state.start !== state.end) return null;
  const line = state.text.slice(start, state.start);
  const caret = state.start;
  if (caret !== end) return null;

  const heading = line.match(/^(#{1,6})$/);
  if (heading) {
    const marker = '#'.repeat(heading[1].length);
    return replaceRange(state.text, start, caret, `${marker} `);
  }
  if (line === '-' || line === '*') return replaceRange(state.text, start, caret, '- ');
  if (line === '+') return replaceRange(state.text, start, caret, '- ');
  const ordered = line.match(/^(\d{1,9})\.$/);
  if (ordered) return replaceRange(state.text, start, caret, `${ordered[1]}. `);
  if (line === '[]' || line === '[ ]' || line === '[x]' || line === '[X]') {
    return replaceRange(state.text, start, caret, '- [ ] ');
  }
  if (line === '>') return replaceRange(state.text, start, caret, '> ');
  if (line === '```') {
    return replaceRange(state.text, start, caret, '```\n\n```', start + 4);
  }
  if (line === '---' || line === '***') return replaceRange(state.text, start, caret, '---');
  return null;
}

export function autoPair(state: TextState, key: string): TextEdit | null {
  const { text, start, end } = state;
  const markers: Record<string, string> = { '*': '**', '_': '_', '`': '`', '~': '~~' };
  const marker = markers[key];
  if (!marker) return null;

  if (start !== end) {
    const selected = text.slice(start, end);
    const wrap = key === '*' || key === '~' ? marker : key;
    return replaceRange(text, start, end, `${wrap}${selected}${wrap}`);
  }

  const next = text[start] ?? '';
  if (next === key) {
    return { text, start: start + 1, end: start + 1 };
  }
  if (next && /\w/.test(next)) return null;
  const wrap = key === '*' || key === '~' ? marker : key;
  return replaceRange(text, start, end, `${wrap}${wrap}`, start + wrap.length);
}

function nextMarker(marker: string): string {
  const ordered = marker.match(/^(\d{1,9})([.)])$/);
  if (ordered) return `${Number(ordered[1]) + 1}${ordered[2]}`;
  return marker;
}

export function enterKey(state: TextState): TextEdit | null {
  const { text, start } = state;
  const { start: lineStart, end: lineEnd } = lineBounds(text, start);
  const line = text.slice(lineStart, lineEnd);
  const caretInLine = start - lineStart;

  const list = line.match(LIST_RE);
  if (list) {
    const content = list[3];
    const indent = list[1];
    const marker = list[2];
    if (!content.trim()) {
      return replaceLine(state, lineStart, lineEnd, '');
    }
    const task = content.match(TASK_RE);
    const continued = task ? '- [ ] ' : `${indent}${nextMarker(marker)} `;
    const insertAt = lineStart + caretInLine;
    const next = text.slice(0, insertAt) + `\n${continued}` + text.slice(insertAt);
    const caret = insertAt + 1 + continued.length;
    return { text: next, start: caret, end: caret };
  }

  const quote = line.match(QUOTE_RE);
  if (quote) {
    const content = quote[2];
    if (!content.trim()) return replaceLine(state, lineStart, lineEnd, '');
    const insertAt = lineStart + caretInLine;
    const next = text.slice(0, insertAt) + `\n${quote[1]}` + text.slice(insertAt);
    const caret = insertAt + 1 + quote[1].length;
    return { text: next, start: caret, end: caret };
  }

  return null;
}

export function backspaceKey(state: TextState): TextEdit | null {
  if (state.start !== state.end) return null;
  const { start, end } = lineBounds(state.text, state.start);
  if (state.start !== start) return null;
  const line = state.text.slice(start, end);
  if (LIST_RE.test(line) || QUOTE_RE.test(line)) {
    return replaceLine(state, start, end, '');
  }
  return null;
}

export function tabKey(state: TextState, shift = false): TextEdit | null {
  const { text, start, end } = state;
  const rangeStart = text.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
  const newline = text.indexOf('\n', end);
  const rangeEnd = newline === -1 ? text.length : newline;
  const block = text.slice(rangeStart, rangeEnd);
  const lines = block.split('\n');

  if (shift) {
    const out = lines
      .map((line) => line.replace(/^ {1,2}/, ''))
      .join('\n');
    if (out === block) return null;
    const next = text.slice(0, rangeStart) + out + text.slice(rangeEnd);
    const delta = block.length - out.length;
    return {
      text: next,
      start: Math.max(rangeStart, start - delta),
      end: Math.max(rangeStart, end - delta),
    };
  }

  const out = lines.map((line) => `  ${line}`).join('\n');
  const next = text.slice(0, rangeStart) + out + text.slice(rangeEnd);
  return { text: next, start: start + 2, end: end + 2 };
}

function prefixLine(state: TextState, prefix: string, toggle = true): TextEdit {
  const { start, end } = lineBounds(state.text, state.start);
  const line = state.text.slice(start, end);
  const next = toggle && line.startsWith(prefix) ? line.slice(prefix.length) : `${prefix}${line}`;
  const delta = next.length - line.length;
  return {
    text: state.text.slice(0, start) + next + state.text.slice(end),
    start: start + Math.max(0, delta),
    end: end + delta,
  };
}

export function applyBlockType(state: TextState, type: BlockType): TextEdit {
  const { text, start, end } = state;
  const { start: lineStart, end: lineEnd } = lineBounds(text, start);

  switch (type) {
    case 'h1':
    case 'h2':
    case 'h3': {
      const level = Number(type[1]);
      const line = text.slice(lineStart, lineEnd);
      const stripped = line.replace(HEADING_RE, '');
      const next = `${'#'.repeat(level)} ${stripped}`;
      const delta = next.length - line.length;
      return {
        text: text.slice(0, lineStart) + next + text.slice(lineEnd),
        start: lineStart + Math.max(0, delta),
        end: lineEnd + delta,
      };
    }
    case 'bullet':
      return prefixLine(state, '- ');
    case 'numbered':
      return prefixLine(state, '1. ');
    case 'task':
      return prefixLine(state, '- [ ] ');
    case 'quote':
      return prefixLine(state, '> ');
    case 'code': {
      const selected = text.slice(start, end) || 'code';
      const insert = `\`\`\`\n${selected}\n\`\`\``;
      return replaceRange(text, start, end, insert, start + 4 + selected.length);
    }
    case 'divider': {
      const insert = lineStart === 0 ? '---\n\n' : '\n\n---\n\n';
      const offset = lineStart === 0 ? 4 : lineStart + 6;
      return replaceRange(text, lineStart, lineStart, insert, offset);
    }
    case 'table': {
      const insert = '| Column | Column |\n| --- | --- |\n| Cell | Cell |';
      return replaceRange(text, lineStart, lineStart, insert, lineStart + 2);
    }
    case 'link': {
      const selected = text.slice(start, end) || 'link text';
      return replaceRange(text, start, end, `[${selected}](https://)`, start + selected.length + 3);
    }
    case 'image': {
      const selected = text.slice(start, end) || 'image';
      return replaceRange(text, start, end, `![${selected}](image.png)`, start + selected.length + 3);
    }
  }
}

export function wrapSelection(state: TextState, marker: '**' | '_' | '~~'): TextEdit {
  const { text, start, end } = state;
  if (start === end) {
    return replaceRange(text, start, end, `${marker}${marker}`, start + marker.length);
  }
  const selected = text.slice(start, end);
  const wrapped = `${marker}${selected}${marker}`;
  const already = selected.startsWith(marker) && selected.endsWith(marker) && selected.length >= marker.length * 2;
  const insert = already ? selected.slice(marker.length, selected.length - marker.length) : wrapped;
  const caret = already ? start + insert.length : end + marker.length * 2;
  return replaceRange(text, start, end, insert, caret);
}

export function currentLinePrefix(text: string, pos: number): string {
  const { start } = lineBounds(text, pos);
  return text.slice(start, pos);
}

export function slashQueryAt(text: string, pos: number): string | null {
  const prefix = currentLinePrefix(text, pos);
  const match = prefix.match(/(?:^|\s)\/([\w-]*)$/);
  return match ? match[1] : null;
}
