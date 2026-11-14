import { getPlatform } from '../platform/runtime';
import type { OgItem } from '../types/OgItem';
import { normalizeAlarmSound } from './alarmTone';

const STORAGE_KEY = 'og.reminders.dismissed';
const POLL_MS = 30_000;
const SNOOZE_MS = 10 * 60_000;
const fired = new Set<string>();
const scheduled = new Map<string, number>();

type Dismissals = Record<string, number>;

function reminderTime(item: OgItem): number | undefined {
  const value = item.metadata.reminderAt;
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function readDismissals(): Dismissals {
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Dismissals)
      : {};
  } catch {
    return {};
  }
}

function writeDismissals(record: Dismissals): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(record));
  } catch {
    // storage may be unavailable; dismissal simply won't persist
  }
}

export function dismissNote(id: string): void {
  writeDismissals({ ...readDismissals(), [id]: Date.now() });
}

export function isDismissed(id: string): boolean {
  return typeof readDismissals()[id] === 'number';
}

export function clearDismissal(id: string): void {
  const record = readDismissals();
  delete record[id];
  writeDismissals(record);
}

export function dueReminders(items: OgItem[], now = Date.now()): OgItem[] {
  const dismissed = readDismissals();
  return items.filter((item) => {
    const at = reminderTime(item);
    return at !== undefined && at <= now && typeof dismissed[item.id] !== 'number';
  });
}

export function upcomingReminders(items: OgItem[], now = Date.now(), limit = 1): OgItem[] {
  const dismissed = readDismissals();
  return items
    .filter((item) => {
      const at = reminderTime(item);
      return at !== undefined && at > now && typeof dismissed[item.id] !== 'number';
    })
    .sort((a, b) => (reminderTime(a) ?? 0) - (reminderTime(b) ?? 0))
    .slice(0, limit);
}

export function startReminderWatcher(
  getItems: () => OgItem[],
  onDue: (note: OgItem) => void,
): () => void {
  const tick = () => {
    for (const note of dueReminders(getItems())) {
      const key = `${note.id}:${String(reminderTime(note))}`;
      if (fired.has(key)) continue;
      fired.add(key);
      onDue(note);
    }
  };

  tick();
  const timer = setInterval(tick, POLL_MS);
  return () => clearInterval(timer);
}

function notificationBody(note: OgItem): string | undefined {
  const body = note.metadata.body;
  if (typeof body !== 'string') return undefined;
  const text = body.trim();
  return text ? text.slice(0, 160) : undefined;
}

export async function scheduleReminderForNote(note: OgItem): Promise<void> {
  const at = reminderTime(note);
  if (at === undefined || at <= Date.now()) return;
  const title = note.title.trim() || 'Untitled note';
  const soundUri = normalizeAlarmSound(note.metadata.alarmSoundUri);
  try {
    await getPlatform().notifications.schedule({
      id: note.id,
      title,
      body: notificationBody(note),
      at: new Date(at),
      soundUri,
    });
  } catch {
    // Notifications are best-effort; the alarm trigger below still fires.
  }
  try {
    await getPlatform().alarm.schedule({ id: note.id, at: new Date(at), uri: soundUri, title });
  } catch {
    // The notification still fires; only the loud alarm is skipped.
  }
  scheduled.set(note.id, at);
}

export function cancelReminderForNote(id: string): void {
  scheduled.delete(id);
  void getPlatform().notifications.cancel(id).catch(() => undefined);
  void getPlatform().alarm.cancelSchedule(id).catch(() => undefined);
  void getPlatform().alarm.stop().catch(() => undefined);
}

export function syncReminderNotifications(items: OgItem[], now = Date.now()): void {
  for (const item of items) {
    const at = reminderTime(item);
    if (at === undefined) {
      scheduled.delete(item.id);
    } else if (at > now && !isDismissed(item.id)) {
      if (scheduled.get(item.id) !== at) void scheduleReminderForNote(item);
    } else {
      cancelReminderForNote(item.id);
    }
  }
}

export function initReminderNotifications(hooks: { onSnooze: (id: string, at: number) => void }): () => void {
  const notifications = getPlatform().notifications;
  const alarm = getPlatform().alarm;
  const unsubscribe = notifications.onAction(({ id, actionId }) => {
    if (actionId === 'snooze') {
      void alarm.stop().catch(() => undefined);
      clearDismissal(id);
      hooks.onSnooze(id, Date.now() + SNOOZE_MS);
    } else if (actionId === 'dismiss') {
      void alarm.stop().catch(() => undefined);
      dismissNote(id);
      cancelReminderForNote(id);
    }
  });

  void notifications.requestPermission().catch(() => false);
  return unsubscribe;
}