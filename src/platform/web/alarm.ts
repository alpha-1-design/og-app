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

  async prepareSound(options: { id: string; uri: string }): Promise<{ uri: string; durationMs: number }> {
    // Web alarms go through the in-app watcher with the original URI; no snapshot.
    void options.id;
    return { uri: options.uri, durationMs: 0 };
  }

  async clearSound(id: string): Promise<void> {
    void id;
  }
}
