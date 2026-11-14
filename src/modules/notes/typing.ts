export interface TypingResult {
  text: string;
  caret: number;
}

/** Sentence start = beginning of text or right after . ! ? plus whitespace/newline. */
export function isSentenceStart(text: string, caret: number): boolean {
  const before = text.slice(0, caret);
  if (!before.trim()) return true;
  return /[.!?][\s\n]+$/.test(before);
}

/**
 * Character insertion with quiet niceties: sentence capitalization and
 * double-space to ". " — no models, just rules.
 */
export function insertKey(text: string, caret: number, key: string, options: { sentenceCase?: boolean } = {}): TypingResult {
  const sentenceCase = options.sentenceCase ?? true;

  if (key === ' ') {
    const before = text.slice(0, caret);
    const trailing = /[ \t]+$/.exec(before)?.[0].length ?? 0;
    if (trailing === 1) {
      return { text: `${before.slice(0, -1)}. ${text.slice(caret)}`, caret: caret + 1 };
    }
    return { text: before + key + text.slice(caret), caret: caret + 1 };
  }

  const insert = sentenceCase && /^[a-z]$/.test(key) && isSentenceStart(text, caret) ? key.toUpperCase() : key;
  return { text: text.slice(0, caret) + insert + text.slice(caret), caret: caret + insert.length };
}

/** Plain deletion used when markdown-aware backspace cannot improve on it. */
export function deleteAt(text: string, caret: number): TypingResult {
  if (caret <= 0) return { text, caret };
  return { text: text.slice(0, caret - 1) + text.slice(caret), caret: caret - 1 };
}

export function moveByChar(text: string, caret: number, delta: number): number {
  return Math.max(0, Math.min(text.length, caret + delta));
}
