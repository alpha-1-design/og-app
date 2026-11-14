import { registerPlugin } from '@capacitor/core';
import type { AlarmApi } from '../index';

interface AlarmPlugin {
  start(options: { uri?: string; title: string }): Promise<void>;
  stop(): Promise<void>;
  isSounding(): Promise<{ sounding: boolean }>;
  schedule(options: { id: string; at: number; uri?: string; title: string }): Promise<void>;
  cancelSchedule(id: string): Promise<void>;
}

const alarm = registerPlugin<AlarmPlugin>('Alarm');

export class CapacitorAlarm implements AlarmApi {
  async start(options: { uri?: string; title: string }): Promise<void> {
    await alarm.start({ uri: options.uri, title: options.title });
  }

  async stop(): Promise<void> {
    await alarm.stop();
  }

  async isSounding(): Promise<boolean> {
    return (await alarm.isSounding()).sounding;
  }

  async schedule(options: { id: string; at: Date; uri?: string; title: string }): Promise<void> {
    await alarm.schedule({ id: options.id, at: options.at.getTime(), uri: options.uri, title: options.title });
  }

  async cancelSchedule(id: string): Promise<void> {
    await alarm.cancelSchedule(id);
  }
}
