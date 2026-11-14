import type { DatabaseApi } from '../index';

export class TauriDatabase implements DatabaseApi {
  async get(): Promise<never> {
    throw new Error('TauriDatabase.get not implemented');
  }

  async put(): Promise<never> {
    throw new Error('TauriDatabase.put not implemented');
  }

  async remove(): Promise<void> {
    throw new Error('TauriDatabase.remove not implemented');
  }

  async all(): Promise<never> {
    throw new Error('TauriDatabase.all not implemented');
  }
}
