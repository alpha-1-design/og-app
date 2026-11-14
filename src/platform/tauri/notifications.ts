import type { NotificationReminder, NotificationsApi } from '../index';

function unavailable(): never {
  throw new Error('Scheduled notifications are not implemented for Tauri.');
}

export class TauriNotifications implements NotificationsApi {
  async requestPermission(): Promise<boolean> {
    return unavailable();
  }

  async schedule(reminder: NotificationReminder): Promise<void> {
    void reminder;
    unavailable();
  }

  async cancel(id: string): Promise<void> {
    void id;
    unavailable();
  }

  async pending(): Promise<Array<{ id: string; at: Date }>> {
    return unavailable();
  }

  onAction(): () => void {
    return unavailable();
  }
}