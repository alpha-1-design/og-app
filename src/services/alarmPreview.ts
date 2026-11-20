import { getPlatform } from '../platform/runtime';

/**
 * Auditions an alarm portion in the WebView: decodes the chosen audio with
 * WebAudio and loops the selected range so the user can hear exactly what
 * will ring. The alarm itself uses the native AAC snapshot written by
 * AlarmSoundStore; this preview never needs one.
 */

let context: AudioContext | null = null;
let source: AudioBufferSourceNode | null = null;
let buffer: AudioBuffer | null = null;
let bufferUri: string | null = null;

/** Clamps a requested portion to the track, keeping start <= end. */
export function clampPortion(
  startSec: number,
  endSec: number,
  durationSec: number,
): { start: number; end: number } {
  const round = (value: number) => Math.round(value * 100) / 100;
  const max = Number.isFinite(durationSec) ? Math.max(0, durationSec) : 0;
  const safeStart = round(Math.min(Math.max(0, Number.isFinite(startSec) ? startSec : 0), max));
  const safeEnd = round(Math.min(Math.max(safeStart, Number.isFinite(endSec) ? endSec : safeStart), max));
  return { start: safeStart, end: safeEnd };
}

async function ensureContext(): Promise<AudioContext> {
  if (!context) context = new AudioContext();
  if (context.state === 'suspended') await context.resume();
  return context;
}

async function readAudioBytes(uri: string): Promise<ArrayBuffer | null> {
  try {
    if (/^(blob|data|https?):/.test(uri)) {
      const response = await fetch(uri);
      return await response.arrayBuffer();
    }
    const bytes = await getPlatform().filesystem.readUriBytes(uri);
    // decodeAudioData detaches the buffer, so hand it a private copy.
    return bytes.slice().buffer;
  } catch {
    return null;
  }
}

/**
 * Decodes the audio for previewing (cached per URI). Returns the track
 * duration in seconds, or null when the file cannot be read or decoded.
 */
export async function loadPreview(uri: string): Promise<{ duration: number } | null> {
  if (!uri) return null;
  if (bufferUri === uri && buffer) return { duration: buffer.duration };
  stopPreview();
  const bytes = await readAudioBytes(uri);
  if (!bytes) return null;
  try {
    const ctx = await ensureContext();
    const decoded = await ctx.decodeAudioData(bytes);
    buffer = decoded;
    bufferUri = uri;
    return { duration: decoded.duration };
  } catch {
    return null;
  }
}

/** Loops the chosen portion. Safe to call with no loaded preview. */
export function playPreview(startSec: number, endSec: number): void {
  if (!buffer || !context) return;
  stopPreview();
  const portion = clampPortion(startSec, endSec, buffer.duration);
  const node = context.createBufferSource();
  node.buffer = buffer;
  const loopable = portion.end - portion.start >= 0.05;
  node.loop = loopable;
  node.loopStart = portion.start;
  node.loopEnd = Math.max(portion.start + 0.05, portion.end);
  node.connect(context.destination);
  node.start(0, portion.start, loopable ? undefined : portion.end - portion.start);
  source = node;
}

export function stopPreview(): void {
  if (!source) return;
  try {
    source.stop();
  } catch {
    // Already stopped.
  }
  try {
    source.disconnect();
  } catch {
    // Already disconnected.
  }
  source = null;
}

export function previewActive(): boolean {
  return source !== null;
}

/** Frees the decoded audio and closes the AudioContext. */
export function releasePreview(): void {
  stopPreview();
  buffer = null;
  bufferUri = null;
  if (context) {
    void context.close().catch(() => undefined);
    context = null;
  }
}
