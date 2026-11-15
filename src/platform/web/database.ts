import type { DatabaseApi } from '../index';

const DB_NAME = 'og';

const BLOCKED_MESSAGE =
  'The library is open in another tab or window. Close the other OG tabs and try again.';

function open(version?: number, create: string[] = []): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, version);
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const name of create) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      // Never hold an upgrade hostage: release the connection when another
      // instance needs a newer schema, otherwise the app hangs on startup.
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onblocked = () => reject(new Error(BLOCKED_MESSAGE));
    request.onerror = () => reject(request.error ?? new Error('Could not open the library database.'));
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
    if (!db || !db.objectStoreNames.contains(store)) {
      db?.close();
      this.#db = null;
      // Upgrade in one step to the next version that carries this store, and
      // leave the previous connection closed so the upgrade cannot block itself.
      const version = db ? db.version + 1 : undefined;
      db = await open(version, [store]).catch((error: unknown) => {
        this.#db = null;
        throw error;
      });
      this.#db = db;
    }
    return db;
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

  putMany<T>(store: string, values: T[]): Promise<void> {
    if (values.length === 0) return Promise.resolve();
    for (const value of values) {
      if (typeof (value as { id?: unknown }).id !== 'string') {
        return Promise.reject(new TypeError('Record must have a string id'));
      }
    }
    return this.#serialize(async () => {
      const db = await this.#ensure(store);
      const transaction = db.transaction(store, 'readwrite');
      const objectStore = transaction.objectStore(store);
      for (const value of values) objectStore.put(value);
      await complete(transaction);
    });
  }

  remove(store: string, id: string): Promise<void> {
    return this.#transaction(store, 'readwrite', (s) => s.delete(id)).then(() => undefined);
  }

  all<T>(store: string): Promise<T[]> {
    return this.#transaction<T[]>(store, 'readonly', (s) => s.getAll() as IDBRequest<T[]>);
  }
}
