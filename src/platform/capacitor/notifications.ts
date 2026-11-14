import { registerPlugin } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import type { LocalNotificationSchema } from '@capacitor/local-notifications';
import type { NotificationReminder, NotificationsApi } from '../index';

const REMINDER_CHANNEL = 'og-reminders';
const ALARM_CHANNEL = 'og-alarms';
const REMINDER_PRIVATE_CHANNEL = 'og-reminders-private';
const ALARM_PRIVATE_CHANNEL = 'og-alarms-private';
const ACTION_GROUP = 'REMINDER_ACTIONS';
const SMALL_ICON = 'ic_stat_reminder';
const DEFAULT_LABELS = { snooze: 'Snooze 10m', dismiss: 'Dismiss' };

export const SNOOZE_MS = 10 * 60_000;

interface ReminderStorePlugin {
  put(options: { key: string; notification: LocalNotificationSchema }): Promise<void>;
  remove(options: { key: string }): Promise<void>;
  actionLabels(): Promise<typeof DEFAULT_LABELS>;
}

const reminderStore = registerPlugin<ReminderStorePlugin>('ReminderStore');

// Android notification ids are 32-bit, so derive a stable one from the note id.
function notificationId(noteId: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < noteId.length; index += 1) {
    hash = Math.imul(hash ^ noteId.charCodeAt(index), 0x01000193);
  }
  return hash & 0x7fffffff;
}

function noteIdOf(extra: unknown): string | null {
  if (extra === null || typeof extra !== 'object') return null;
  const value = (extra as { noteId?: unknown }).noteId;
  return typeof value === 'string' ? value : null;
}

function build(id: string, title: string, body: string, at: Date, soundUri?: string): LocalNotificationSchema {
  return {
    id: notificationId(id),
    title,
    body,
    channelId: lockScreenPrivate ? REMINDER_PRIVATE_CHANNEL : REMINDER_CHANNEL,
    actionTypeId: ACTION_GROUP,
    smallIcon: SMALL_ICON,
    autoCancel: true,
    isExactNotification: true,
    isExactMandatory: false,
    extra: soundUri ? { noteId: id, alarmSoundUri: soundUri } : { noteId: id },
    schedule: { at, allowWhileIdle: true },
  };
}

async function persist(notification: LocalNotificationSchema): Promise<void> {
  try {
    await reminderStore.put({ key: String(notification.id), notification });
  } catch {
    // Boot restore is best-effort; scheduling already succeeded.
  }
}

let ready: Promise<void> | null = null;
let lockScreenPrivate = false;

function ensureReady(): Promise<void> {
  ready ??= (async () => {
    const labels = await reminderStore.actionLabels().catch(() => DEFAULT_LABELS);
    await LocalNotifications.createChannel({
      id: REMINDER_CHANNEL,
      name: 'OG reminders',
      description: 'Scheduled note reminders',
      importance: 4,
      visibility: 1,
      vibration: true,
      lights: true,
    });
    await LocalNotifications.createChannel({
      id: ALARM_CHANNEL,
      name: 'OG alarms',
      description: 'Louder alarms that must not be missed',
      importance: 4,
      visibility: 1,
      vibration: true,
      lights: true,
    });
    await LocalNotifications.createChannel({
      id: REMINDER_PRIVATE_CHANNEL,
      name: 'OG reminders (private)',
      description: 'Reminders that hide their content on the lock screen',
      importance: 4,
      visibility: 0,
      vibration: true,
      lights: true,
    });
    await LocalNotifications.createChannel({
      id: ALARM_PRIVATE_CHANNEL,
      name: 'OG alarms (private)',
      description: 'Alarms that hide their content on the lock screen',
      importance: 4,
      visibility: 0,
      vibration: true,
      lights: true,
    });
    await LocalNotifications.registerActionTypes({
      types: [
        {
          id: ACTION_GROUP,
          actions: [
            { id: 'snooze', title: labels.snooze },
            { id: 'dismiss', title: labels.dismiss },
          ],
        },
      ],
    });
  })().catch((error: unknown) => {
    ready = null;
    throw error;
  });
  return ready;
}

async function snooze(noteId: string, previous: LocalNotificationSchema): Promise<void> {
  const extra = previous.extra;
  const soundUri = typeof extra?.alarmSoundUri === 'string' ? extra.alarmSoundUri : undefined;
  const next = build(noteId, previous.title, previous.body, new Date(Date.now() + SNOOZE_MS), soundUri);
  await LocalNotifications.schedule({ notifications: [next] });
  await persist(next);
}

export class CapacitorNotifications implements NotificationsApi {
  async requestPermission(): Promise<boolean> {
    try {
      await ensureReady();
      const current = await LocalNotifications.checkPermissions();
      if (current.display === 'granted') return true;
      if (current.display === 'denied') return false;
      const requested = await LocalNotifications.requestPermissions();
      return requested.display === 'granted';
    } catch {
      return false;
    }
  }

  // Android 12+ gates exact alarms behind a per-app "Alarms & reminders" toggle;
  // without it the plugin falls back to an inexact alarm rather than dropping it.
  async schedule(reminder: NotificationReminder): Promise<void> {
    if (!Number.isFinite(reminder.at.getTime())) return;
    await ensureReady();
    const notification = build(
      reminder.id,
      `Reminder · ${reminder.title}`,
      reminder.body?.trim() || 'Tap to open OG.',
      reminder.at,
      reminder.soundUri,
    );
    await LocalNotifications.schedule({ notifications: [notification] });
    await persist(notification);
  }

  async cancel(id: string): Promise<void> {
    const key = String(notificationId(id));
    try {
      await LocalNotifications.cancel({ notifications: [{ id: Number(key) }] });
    } finally {
      await reminderStore.remove({ key }).catch(() => undefined);
    }
  }

  async pending(): Promise<Array<{ id: string; at: Date }>> {
    const { notifications } = await LocalNotifications.getPending();
    return notifications.flatMap((notification) => {
      const id = noteIdOf(notification.extra);
      const at = notification.schedule?.at;
      return id && at ? [{ id, at: new Date(at) }] : [];
    });
  }

  async setLockScreenPrivate(enabled: boolean): Promise<void> {
    lockScreenPrivate = enabled;
  }

  onAction(listener: (action: { id: string; actionId: string }) => void): () => void {
    let disposed = false;
    let handle: PluginListenerHandle | null = null;

    void LocalNotifications.addListener('localNotificationActionPerformed', (event) => {
      const id = noteIdOf(event.notification?.extra);
      if (!id) return;
      if (event.actionId === 'snooze') void snooze(id, event.notification).catch(() => undefined);
      if (event.actionId === 'dismiss') void this.cancel(id).catch(() => undefined);
      listener({ id, actionId: event.actionId });
    }).then((registered) => {
      if (disposed) void registered.remove();
      else handle = registered;
    }).catch(() => undefined);

    return () => {
      disposed = true;
      void handle?.remove();
    };
  }
}