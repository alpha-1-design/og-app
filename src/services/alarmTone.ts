export const ALARM_ESCALATION_MS = 15_000;
export const ALARM_SWELL_ON_MS = 2_000;
export const ALARM_SWELL_OFF_MS = 1_000;
export const ALARM_SOUND_NONE = 'none';

const VOLUME_STEPS = 10;

export function volumeSteps(elapsedMs: number): number {
  if (!Number.isFinite(elapsedMs)) return elapsedMs > 0 ? 1 : 0;
  if (elapsedMs <= 0) return 0;
  const t = Math.min(1, elapsedMs / ALARM_ESCALATION_MS);
  return Math.round(t * VOLUME_STEPS) / VOLUME_STEPS;
}

export function patternGain(elapsedMs: number): number {
  if (!Number.isFinite(elapsedMs) || elapsedMs < ALARM_ESCALATION_MS) return 1;
  const phase = (elapsedMs - ALARM_ESCALATION_MS) % (ALARM_SWELL_ON_MS + ALARM_SWELL_OFF_MS);
  return phase < ALARM_SWELL_ON_MS ? 1 : 0.5;
}

export function snoozeAt(from: number | Date, minutes: number): number {
  const base = from instanceof Date ? from.getTime() : from;
  return base + minutes * 60_000;
}

export function normalizeAlarmSound(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed || undefined;
}

/** The alarm sound a user picked for a note: where it came from, what to ring. */
export interface AlarmSoundSelection {
  /** The chosen library audio URI (sourcePath) — keeps the picker selection. */
  uri: string;
  /** Snapshot file URI written by the native prepareSound; null until ready. */
  file?: string | null;
  /** Portion bounds in seconds; null means the whole track rings. */
  start?: number | null;
  end?: number | null;
}
