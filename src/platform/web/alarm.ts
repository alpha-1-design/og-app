import type { AlarmApi } from '../index';

export class WebAlarm implements AlarmApi {
  async start(): Promise<void> {
    // Web has no alarm stream; reminders fall back to the in-app watcher.
  }

  async stop(): Promise<void> {}

  async isSounding(): Promise<boolean> {
    return false;
  }

  async schedule(): Promise<void> {}

  async cancelSchedule(id: string): Promise<void> {
    void id;
  }
}
