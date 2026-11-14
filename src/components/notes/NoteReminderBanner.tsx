import { useEffect, useState } from 'react';
import type { OgItem } from '../../types/OgItem';
import { upcomingReminders } from '../../services/reminders';

interface NoteReminderBannerProps {
  items: OgItem[];
  firing: OgItem[];
  onOpen: (note: OgItem) => void;
  onDismiss: (note: OgItem) => void;
}

function reminderTime(item: OgItem): number {
  const value = item.metadata.reminderAt;
  return typeof value === 'number' ? value : 0;
}

function relativeFuture(ts: number, now: number): string {
  const minutes = Math.ceil(Math.max(0, ts - now) / 60_000);
  if (minutes < 60) return `in ${minutes}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `in ${hours}h`;
  return `in ${Math.round(hours / 24)}d`;
}

export function NoteReminderBanner({ items, firing, onOpen, onDismiss }: NoteReminderBannerProps) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const active = firing[0];
  const next = active ? undefined : upcomingReminders(items, now)[0];

  if (!active && !next) return null;

  return (
    <div className="pointer-events-none fixed bottom-20 left-1/2 z-40 w-full max-w-md -translate-x-1/2 px-4">
      {active ? (
        <div
          role="status"
          aria-live="polite"
          className="og-toast pointer-events-auto flex items-center gap-3 rounded-[var(--r-lg)] border border-[var(--og-border)] bg-[var(--og-surface)] px-3.5 py-2.5 text-sm text-[var(--og-text)] shadow-[var(--og-shadow)]"
        >
          <span className="min-w-0 flex-1 truncate">Reminder · {active.title}</span>
          <button
            type="button"
            onClick={() => onOpen(active)}
            className="flex-none font-medium text-[var(--og-accent-ink)] hover:text-[var(--og-accent)]"
          >
            Open
          </button>
          <button
            type="button"
            onClick={() => onDismiss(active)}
            className="flex-none font-medium text-[var(--og-muted)] hover:text-[var(--og-text)]"
          >
            Dismiss
          </button>
        </div>
      ) : (
        next && (
          <div className="truncate px-1 text-center font-mono text-[11px] text-[var(--og-muted-2)]">
            Next reminder · {next.title} · {relativeFuture(reminderTime(next), now)}
          </div>
        )
      )}
    </div>
  );
}