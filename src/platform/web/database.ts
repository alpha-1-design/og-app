import type { DatabaseApi } from '../index';

const DB_NAME = 'og';

function open(version?: number, create: string[] = []): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, version);
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const name of create) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function settle<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function complete(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

export class WebDatabase implements DatabaseApi {
  #db: IDBDatabase | null = null;
  #queue: Promise<unknown> = Promise.resolve();

  async #ensure(store: string): Promise<IDBDatabase> {
    let db = this.#db;
    if (!db) {
      db = await open(undefined, [store]);
      this.#db = db;
    }
    if (db.objectStoreNames.contains(store)) return db;
    const version = db.version + 1;
    db.close();
    const upgraded = await open(version, [store]);
    this.#db = upgraded;
    return upgraded;
  }

  #serialize<T>(task: () => Promise<T>): Promise<T> {
    const run = this.#queue.then(task);
    this.#queue = run.catch(() => {});
    return run;
  }

  #transaction<T>(
    store: string,
    mode: IDBTransactionMode,
    op: (objectStore: IDBObjectStore) => IDBRequest<T>,
  ): Promise<T> {
    return this.#serialize(async () => {
      const db = await this.#ensure(store);
      const transaction = db.transaction(store, mode);
      const result = await settle(op(transaction.objectStore(store)));
      await complete(transaction);
      return result;
    });
  }

  get<T>(store: string, id: string): Promise<T | undefined> {
    return this.#transaction<T | undefined>(store, 'readonly', (s) => s.get(id) as IDBRequest<T | undefined>);
  }

  put<T>(store: string, value: T): Promise<void> {
    if (typeof (value as { id?: unknown }).id !== 'string') {
      return Promise.reject(new TypeError('Record must have a string id'));
    }
    return this.#transaction(store, 'readwrite', (s) => s.put(value)).then(() => undefined);
  }

  remove(store: string, id: string): Promise<void> {
    return this.#transaction(store, 'readwrite', (s) => s.delete(id)).then(() => undefined);
  }

  all<T>(store: string): Promise<T[]> {
    return this.#transaction<T[]>(store, 'readonly', (s) => s.getAll() as IDBRequest<T[]>);
  }
}
