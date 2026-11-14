declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined;
}

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// Node 26 defines a `localStorage` global that stays undefined unless the process
// runs with --localstorage-file, and jsdom's copy can be missing too. The app relies
// on the standard Storage API, so tests get an equivalent in-memory implementation.
function installMemoryStorage(): void {
  if (typeof globalThis.localStorage !== 'undefined') return;
  const entries = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return entries.size;
    },
    clear: () => entries.clear(),
    getItem: (key: string) => (entries.has(key) ? entries.get(key)! : null),
    key: (index: number) => Array.from(entries.keys())[index] ?? null,
    removeItem: (key: string) => {
      entries.delete(key);
    },
    setItem: (key: string, value: string) => {
      entries.set(key, String(value));
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: storage,
    configurable: true,
    writable: true,
  });
}

installMemoryStorage();

export {};
