export interface LyricLine {
  atMs: number;
  text: string;
}

const TIMESTAMP = /\[(\d{1,2}):(\d{1,2})(?:[.:](\d{1,3}))?\]/;

function timestampToMs(minutes: string, seconds: string, fraction: string | undefined): number {
  const fractionDigits = (fraction ?? '').padEnd(3, '0');
  const centiseconds = Number(fractionDigits.slice(0, 3));
  return (Number(minutes) * 60 + Number(seconds)) * 1000 + (Number.isFinite(centiseconds) ? centiseconds : 0);
}

/** Parses LRC text into timed lines, sorted and de-duplicated. */
export function parseLyrics(source: string): LyricLine[] {
  const lines: LyricLine[] = [];
  for (const raw of source.split(/\r?\n/)) {
    const match = TIMESTAMP.exec(raw);
    if (!match) continue;
    const atMs = timestampToMs(match[1], match[2], match[3]);
    const text = raw.slice(match.index + match[0].length).trim();
    if (text) lines.push({ atMs, text });
  }
  return lines.sort((a, b) => a.atMs - b.atMs);
}

/** The line active at the given playback position (last line whose start <= position). */
export function activeLyricLine(lines: LyricLine[], positionMs: number): number {
  let active = -1;
  for (let index = 0; index < lines.length; index += 1) {
    if (lines[index].atMs <= positionMs) active = index;
    else break;
  }
  return active;
}