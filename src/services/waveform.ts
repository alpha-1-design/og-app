export const WAVEFORM_BARS = 64;

const cache = new Map<string, WaveformResult>();

export interface WaveformResult {
  bars: number[];
  /** True when peaks could not be measured, so the pattern is decorative only. */
  estimated: boolean;
}

function hash(value: string): number {
  let result = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    result ^= value.charCodeAt(index);
    result = Math.imul(result, 16777619);
  }
  return Math.abs(result >>> 0);
}

/** Deterministic fallback so every track still has a stable visual signature. */
export function fallbackWaveform(seed: string, count = WAVEFORM_BARS): number[] {
  const base = hash(seed);
  return Array.from({ length: count }, (_, index) => {
    const wave = Math.sin(index * 0.42 + (base % 97)) * 0.22
      + Math.sin(index * 1.17 + (base % 53)) * 0.16
      + Math.sin(index * 0.11 + (base % 31)) * 0.2;
    const pulse = Math.abs(Math.sin(index * 0.27 + (base % 17))) * 0.32;
    return Math.max(0.14, Math.min(1, 0.45 + wave + pulse));
  });
}

function peaksFromBuffer(buffer: AudioBuffer, count: number): number[] {
  const channel = buffer.getChannelData(0);
  const block = Math.max(1, Math.floor(channel.length / count));
  const peaks: number[] = [];
  let maximum = 0.001;

  for (let index = 0; index < count; index += 1) {
    const start = index * block;
    const end = Math.min(channel.length, start + block);
    let peak = 0;
    for (let sample = start; sample < end; sample += 1) {
      const value = Math.abs(channel[sample]);
      if (value > peak) peak = value;
    }
    peaks.push(peak);
    if (peak > maximum) maximum = peak;
  }
  return peaks.map((peak) => Math.max(0.12, Math.min(1, peak / maximum)));
}

/** Measures real peaks once; falls back to a clearly labelled preview pattern. */
export async function loadWaveformResult(
  url: string,
  seed: string,
  count = WAVEFORM_BARS,
): Promise<WaveformResult> {
  const key = `${url}|${count}`;
  const cached = cache.get(key);
  if (cached) return cached;

  let result: WaveformResult;
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Waveform fetch failed: ${response.status}`);
    const bytes = await response.arrayBuffer();
    const AudioContextClass = window.AudioContext
      ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) throw new Error('Web Audio unavailable');
    const context = new AudioContextClass();
    try {
      const decoded = await context.decodeAudioData(bytes);
      result = { bars: peaksFromBuffer(decoded, count), estimated: false };
    } finally {
      void context.close().catch(() => undefined);
    }
  } catch {
    result = { bars: fallbackWaveform(seed, count), estimated: true };
  }

  cache.set(key, result);
  return result;
}

/** Backwards-compatible bars-only accessor. */
export async function loadWaveform(url: string, seed: string, count = WAVEFORM_BARS): Promise<number[]> {
  return (await loadWaveformResult(url, seed, count)).bars;
}
