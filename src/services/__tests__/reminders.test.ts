import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getPlatform } from '../../platform/runtime';
import type { OgItem } from '../../types/OgItem';
import {
  clearDismissal,
  dismissNote,
  dueReminders,
  isDismissed,
  startReminderWatcher,
  upcomingReminders,
  syncReminderNotifications,
} from '../reminders';

const STORAGE_KEY = 'og.reminders.dismissed';

function note(id: string, reminderAt?: unknown): OgItem {
  return {
    id,
    kind: 'note',
    title: `Note ${id}`,
    mime: 'text/markdown',
    size: 0,
    blobKey: null,
    sourceDevice: 'local',
    createdAt: 0,
    modifiedAt: 0,
    tags: [],
    collections: [],
    flags: { pinned: false, hidden: false, vault: false },
    metadata: reminderAt === undefined ? {} : { reminderAt },
  };
}

beforeEach(() => localStorage.clear());

afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('dueReminders', () => {
  it('returns notes at or before now with a valid time', () => {
    const items = [
      note('past', 500),
      note('now', 1000),
      note('future', 1500),
      note('text', 'soon'),
      note('nan', Number.NaN),
      note('infinite', Number.POSITIVE_INFINITY),
      note('none'),
    ];

    expect(dueReminders(items, 1000).map((item) => item.id)).toEqual(['past', 'now']);
  });

  it('skips dismissed, trashed, hidden, and vault notes', () => {
    dismissNote('due-dismissed');

    expect(dueReminders([
      note('due-dismissed', 500),
      note('due-open', 500),
      { ...note('due-trashed', 500), metadata: { reminderAt: 500, deletedAt: 1 } },
      { ...note('due-hidden', 500), flags: { pinned: false, hidden: true, vault: false } },
      { ...note('due-vault', 500), flags: { pinned: false, hidden: false, vault: true } },
    ], 1000).map((item) => item.id)).toEqual(['due-open']);
  });
});

describe('upcomingReminders', () => {
  it('returns future reminders sorted ascending and limited', () => {
    const items = [note('late', 3000), note('soon', 1500), note('past', 500), note('now', 1000)];

    expect(upcomingReminders(items, 1000, 5).map((item) => item.id)).toEqual(['soon', 'late']);
    expect(upcomingReminders(items, 1000, 1).map((item) => item.id)).toEqual(['soon']);
  });

  it('skips dismissed notes', () => {
    dismissNote('upcoming-dismissed');

    expect(upcomingReminders([note('upcoming-dismissed', 2000), note('upcoming-open', 2000)], 1000, 5).map((item) => item.id)).toEqual([
      'upcoming-open',
    ]);
  });
});

describe('startReminderWatcher', () => {
  it('fires each reminder once per reminder time and stops polling', () => {
    vi.useFakeTimers();
    vi.setSystemTime(1000);
    const items = [note('watch-dedupe', 1000)];
    const onDue = vi.fn();

    const stop = startReminderWatcher(() => items, onDue);
    expect(onDue).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(30_000);
    expect(onDue).toHaveBeenCalledTimes(1);

    items[0] = note('watch-dedupe', 5000);
    vi.advanceTimersByTime(30_000);
    expect(onDue).toHaveBeenCalledTimes(2);

    stop();
    vi.advanceTimersByTime(30_000);
    expect(onDue).toHaveBeenCalledTimes(2);
  });

  it('keeps dedupe state across watcher restarts', () => {
    vi.useFakeTimers();
    vi.setSystemTime(10_000);
    const items = [note('watch-restart', 10_000)];
    const onDue = vi.fn();

    startReminderWatcher(() => items, onDue)();
    startReminderWatcher(() => items, onDue);

    expect(onDue).toHaveBeenCalledTimes(1);
  });
});

describe('reminder scheduling', () => {
  it('cancels a scheduled notification when its note is cleared or trashed without stopping an alarm', async () => {
    const platform = getPlatform();
    const notificationCancel = vi.spyOn(platform.notifications, 'cancel').mockResolvedValue(undefined);
    const alarmCancel = vi.spyOn(platform.alarm, 'cancelSchedule').mockResolvedValue(undefined);
    const alarmStop = vi.spyOn(platform.alarm, 'stop').mockResolvedValue(undefined);
    const at = Date.now() + 60_000;
    const scheduledNote = note('scheduled', at);

    syncReminderNotifications([scheduledNote]);
    await Promise.resolve();
    await Promise.resolve();
    expect(platform.notifications.schedule).toBeDefined();

    syncReminderNotifications([{ ...scheduledNote, metadata: {} }]);
    await vi.waitFor(() => {
      expect(notificationCancel).toHaveBeenCalledWith('scheduled');
      expect(alarmCancel).toHaveBeenCalledWith('scheduled');
    });
    expect(alarmStop).not.toHaveBeenCalled();
  });

  it('rings the prepared snapshot file instead of the raw device URI', async () => {
    const platform = getPlatform();
    const alarmSchedule = vi.spyOn(platform.alarm, 'schedule').mockResolvedValue(undefined);
    const notifySchedule = vi.spyOn(platform.notifications, 'schedule').mockResolvedValue(undefined);
    const at = Date.now() + 60_000;
    const snapshotNote = {
      ...note('snapshot', at),
      metadata: {
        reminderAt: at,
        alarmSoundUri: 'content://media/music/track-42',
        alarmSoundFile: 'file:///data/user/0/com.og.library/files/alarm-sounds/snapshot.m4a',
        alarmSoundStart: 12.5,
        alarmSoundEnd: 30,
      },
    };
    const rawNote = {
      ...note('raw-uri', at + 1),
      metadata: { reminderAt: at + 1, alarmSoundUri: 'content://media/music/track-42' },
    };

    syncReminderNotifications([snapshotNote, rawNote]);

    await vi.waitFor(() => expect(alarmSchedule).toHaveBeenCalledTimes(2));
    const snapshot = alarmSchedule.mock.calls.find((call) => call[0]?.id === 'snapshot')?.[0];
    const raw = alarmSchedule.mock.calls.find((call) => call[0]?.id === 'raw-uri')?.[0];
    expect(snapshot?.uri).toBe('file:///data/user/0/com.og.library/files/alarm-sounds/snapshot.m4a');
    expect(notifySchedule).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'snapshot', soundUri: 'file:///data/user/0/com.og.library/files/alarm-sounds/snapshot.m4a' }),
    );
    expect(raw?.uri).toBe('content://media/music/track-42');
  });
});

describe('dismissals', () => {
  it('round-trips through localStorage', () => {
    expect(isDismissed('round-trip')).toBe(false);

    dismissNote('round-trip');
    expect(isDismissed('round-trip')).toBe(true);
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Record<string, unknown>;
    expect(typeof stored['round-trip']).toBe('number');

    clearDismissal('round-trip');
    expect(isDismissed('round-trip')).toBe(false);
  });

  it('tolerates malformed and non-numeric data', () => {
    localStorage.setItem(STORAGE_KEY, '{not json');
    expect(isDismissed('broken')).toBe(false);

    localStorage.setItem(STORAGE_KEY, JSON.stringify({ later: 'soon' }));
    expect(isDismissed('later')).toBe(false);
    expect(dueReminders([note('later', 0)], 1)).toHaveLength(1);
  });
});