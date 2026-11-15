import type { DatabaseApi } from '../index';
import { WebDatabase } from '../web/database';

export class CapacitorDatabase implements DatabaseApi {
  constructor(private readonly database: DatabaseApi = new WebDatabase()) {}

  get<T>(store: string, id: string): Promise<T | undefined> {
    return this.database.get<T>(store, id);
  }

  put<T>(store: string, value: T): Promise<void> {
    return this.database.put(store, value);
  }

  async putMany<T>(store: string, values: T[]): Promise<void> {
    if (this.database.putMany) return this.database.putMany(store, values);
    for (const value of values) await this.database.put(store, value);
  }

  remove(store: string, id: string): Promise<void> {
    return this.database.remove(store, id);
  }

  all<T>(store: string): Promise<T[]> {
    return this.database.all<T>(store);
  }
}
