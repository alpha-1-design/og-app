import { getPlatform } from '../platform/runtime';
import type { OgItem } from '../types/OgItem';
import { normalizeAlarmSound } from './alarmTone';

const STORAGE_KEY = 'og.reminders.dismissed';
const SCHEDULED_KEY = 'og.reminders.scheduled';
const POLL_MS = 30_000;
const SNOOZE_MS = 10 * 60_000;
const fired = new Set<string>();
const scheduled = loadScheduled();
const scheduleVersions = new Map<string, number>();
const reminderQueues = new Map<string, Promise<void>>();
let reminderSyncVersion = 0;

function loadScheduled(): Map<string, number> {
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(SCHEDULED_KEY);
    if (!raw) return new Map();
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return new Map();
    return new Map(Object.entries(parsed).filter((entry): entry is [string, number] =>
      typeof entry[1] === 'number' && Number.isFinite(entry[1]),
    ));
  } catch {
    return new Map();
  }
}

function saveScheduled(): void {
  try {
    localStorage.setItem(SCHEDULED_KEY, JSON.stringify(Object.fromEntries(scheduled)));
  } catch {
    // Native schedules still work; only restart-time cleanup loses this hint.
  }
}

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

function isTrash(item: OgItem): boolean {
  return item.flags.hidden || typeof item.metadata.deletedAt === 'number';
}

export function dueReminders(items: OgItem[], now = Date.now()): OgItem[] {
  const dismissed = readDismissals();
  return items.filter((item) => {
    if (item.kind !== 'note' || item.flags.vault || isTrash(item)) return false;
    const at = reminderTime(item);
    return at !== undefined && at <= now && typeof dismissed[item.id] !== 'number';
  });
}

export function upcomingReminders(items: OgItem[], now = Date.now(), limit = 1): OgItem[] {
  const dismissed = readDismissals();
  return items
    .filter((item) => {
      if (item.kind !== 'note' || item.flags.vault || isTrash(item)) return false;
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

function enqueueReminderOperation(id: string, operation: () => Promise<void>): void {
  const previous = reminderQueues.get(id) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(operation).catch(() => undefined).finally(() => {
    if (reminderQueues.get(id) === next) reminderQueues.delete(id);
  });
  reminderQueues.set(id, next);
}

export function scheduleReminderForNote(note: OgItem): Promise<void> {
  const at = reminderTime(note);
  if (at === undefined || at <= Date.now() || note.kind !== 'note' || note.flags.vault || isTrash(note)) return Promise.resolve();
  const version = (scheduleVersions.get(note.id) ?? 0) + 1;
  scheduleVersions.set(note.id, version);
  scheduled.set(note.id, at);
  saveScheduled();
  const title = note.title.trim() || 'Untitled note';
  const soundUri = normalizeAlarmSound(note.metadata.alarmSoundUri);
  // The snapshot (alarmSoundFile) survives reboots and expired content://
  // grants, which is why it wins over the raw device URI when present.
  const alarmUri = normalizeAlarmSound(note.metadata.alarmSoundFile) ?? soundUri;
  enqueueReminderOperation(note.id, async () => {
    if (scheduleVersions.get(note.id) !== version) return;
    try {
      await getPlatform().notifications.schedule({
        id: note.id,
        title,
        body: notificationBody(note),
        at: new Date(at),
        soundUri: alarmUri,
      });
    } catch {
      // Notifications are best-effort; the alarm trigger below still fires.
    }
    try {
      await getPlatform().alarm.schedule({ id: note.id, at: new Date(at), uri: alarmUri, title });
    } catch {
      // The notification still fires; only the loud alarm is skipped.
    }
  });
  return reminderQueues.get(note.id) ?? Promise.resolve();
}

export function cancelReminderForNote(id: string): void {
  scheduleVersions.set(id, (scheduleVersions.get(id) ?? 0) + 1);
  scheduled.delete(id);
  saveScheduled();
  enqueueReminderOperation(id, async () => {
    await Promise.all([
      getPlatform().notifications.cancel(id).catch(() => undefined),
      getPlatform().alarm.cancelSchedule(id).catch(() => undefined),
    ]);
  });
}

export function syncReminderNotifications(items: OgItem[], now = Date.now()): void {
  const version = ++reminderSyncVersion;
  const liveIds = new Set(items.map((item) => item.id));
  for (const id of scheduled.keys()) {
    if (!liveIds.has(id)) cancelReminderForNote(id);
  }
  void getPlatform().notifications.pending().then((pending) => {
    if (version !== reminderSyncVersion) return;
    for (const notification of pending) {
      const item = items.find((entry) => entry.id === notification.id);
      const at = item ? reminderTime(item) : undefined;
      if (!item || item.kind !== 'note' || item.flags.vault || isTrash(item) || at === undefined || at <= now || isDismissed(item.id)) {
        cancelReminderForNote(notification.id);
      }
    }
  }).catch(() => undefined);
  for (const item of items) {
    const at = reminderTime(item);
    if (at === undefined || item.kind !== 'note' || item.flags.vault || isTrash(item)) {
      if (scheduled.has(item.id)) cancelReminderForNote(item.id);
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