export interface Touch {
  count: number;
  at: number;
}

export interface Highlight {
  start: number;
  end: number;
}

const DAY_MS = 86_400_000;

/** Frecency: frequency weighted by a 30-day half-life, so recent wins but history matters. */
export function frecencyScore(touch: Touch, now: number): number {
  return touch.count * Math.pow(0.5, (now - touch.at) / (30 * DAY_MS));
}

/** Merge every case-insensitive occurrence of any term into non-overlapping highlight ranges. */
export function highlight(text: string, terms: string[]): Highlight[] {
  const lower = text.toLowerCase();
  const ranges: Highlight[] = [];

  for (const term of terms) {
    if (!term) continue;
    for (let at = lower.indexOf(term); at !== -1; at = lower.indexOf(term, at + term.length)) {
      ranges.push({ start: at, end: at + term.length });
    }
  }

  return ranges.sort((a, b) => a.start - b.start).reduce<Highlight[]>((merged, range) => {
    const last = merged.at(-1);
    if (last && range.start <= last.end) last.end = Math.max(last.end, range.end);
    else merged.push({ ...range });
    return merged;
  }, []);
}
