import type { AlarmApi } from '../index';

function unavailable(): never {
  throw new Error('Alarm playback is not implemented for Tauri.');
}

export class TauriAlarm implements AlarmApi {
  async start(): Promise<void> {
    unavailable();
  }

  async stop(): Promise<void> {
    unavailable();
  }

  async isSounding(): Promise<boolean> {
    return unavailable();
  }

  async schedule(): Promise<void> {
    unavailable();
  }

  async cancelSchedule(id: string): Promise<void> {
    void id;
    unavailable();
  }

  async prepareSound(): Promise<{ uri: string; durationMs: number }> {
    return unavailable();
  }

  async clearSound(id: string): Promise<void> {
    void id;
    unavailable();
  }
}
