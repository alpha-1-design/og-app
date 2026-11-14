import type { NotificationReminder, NotificationsApi } from '../index';

interface WebTimer {
  at: number;
  timer: ReturnType<typeof setTimeout>;
}

export class WebNotifications implements NotificationsApi {
  private timers = new Map<string, WebTimer>();

  async requestPermission(): Promise<boolean> {
    if (typeof Notification === 'undefined') return false;
    if (Notification.permission === 'granted') return true;
    if (Notification.permission === 'denied') return false;
    try {
      return (await Notification.requestPermission()) === 'granted';
    } catch {
      return false;
    }
  }

  async schedule(reminder: NotificationReminder): Promise<void> {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    await this.cancel(reminder.id);
    const delay = Math.max(0, reminder.at.getTime() - Date.now());
    const timer = setTimeout(() => {
      this.timers.delete(reminder.id);
      new Notification(reminder.title, { body: reminder.body });
    }, delay);
    this.timers.set(reminder.id, { at: reminder.at.getTime(), timer });
  }

  async cancel(id: string): Promise<void> {
    const entry = this.timers.get(id);
    if (!entry) return;
    clearTimeout(entry.timer);
    this.timers.delete(id);
  }

  async pending(): Promise<Array<{ id: string; at: Date }>> {
    return [...this.timers].map(([id, entry]) => ({ id, at: new Date(entry.at) }));
  }

  onAction(): () => void {
    return () => undefined;
  }
}