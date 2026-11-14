import type { DatabaseApi } from '../../platform';
import type { OgItem } from '../../types/OgItem';
import { makeNote, applyPatch } from './notesUtils';
import type { NoteInput, NotePatch, NotesDataSource, NotesStorage } from './notes.types';

export const WELCOME_BODY = `# Welcome to oG

This is your **private** notebook. Everything stays on this device.

## Try it

- Type #tags anywhere — this note uses #welcome and #og
- Link notes with [[wikilinks]]
- Track tasks with - [ ] checkboxes
- Press **Markdown** in the header to see the source
- Press ? for keyboard shortcuts

This sample note is safe to delete.
`;

export class MemoryNotesStorage implements NotesStorage {
  private items: OgItem[] = [];
  private seeded = false;

  async load(): Promise<OgItem[]> {
    return [...this.items];
  }

  async persist(items: OgItem[]): Promise<void> {
    this.items = [...items];
  }

  async isSeeded(): Promise<boolean> {
    return this.seeded;
  }

  async markSeeded(): Promise<void> {
    this.seeded = true;
  }
}

interface Envelope {
  items: OgItem[];
  seeded: boolean;
}

export function createDatabaseNotesStorage(
  database: DatabaseApi,
  store = 'notes',
): NotesStorage {
  const key = 'all';
  const readEnvelope = () => database.get<Envelope>(store, key);
  return {
    async load() {
      return (await readEnvelope())?.items ?? [];
    },
    async persist(items) {
      const envelope = await readEnvelope();
      await database.put(store, { items, seeded: envelope?.seeded ?? false });
    },
    async isSeeded() {
      return (await readEnvelope())?.seeded ?? false;
    },
    async markSeeded() {
      const envelope = await readEnvelope();
      await database.put(store, { items: envelope?.items ?? [], seeded: true });
    },
  };
}

export interface NotesDataSourceOptions {
  storage?: NotesStorage;
  seedWelcome?: boolean;
  now?: () => number;
}

export function createNotesDataSource(options: NotesDataSourceOptions = {}): NotesDataSource {
  const storage = options.storage ?? new MemoryNotesStorage();
  const seedWelcome = options.seedWelcome ?? true;
  const now = options.now ?? (() => Date.now());
  let map = new Map<string, OgItem>();

  const ready = (async () => {
    let items = await storage.load();
    const seeded = (await storage.isSeeded?.()) ?? false;
    if (!seeded && seedWelcome) {
      if (items.length === 0) {
        items = [makeNote({ body: WELCOME_BODY }, now())];
        await storage.persist(items);
      }
      await storage.markSeeded?.();
    }
    map = new Map(items.map((item) => [item.id, item]));
  })();

  const snapshot = () => [...map.values()];
  const persist = async () => {
    await storage.persist(snapshot());
  };

  return {
    async list() {
      await ready;
      return snapshot();
    },
    async get(id) {
      await ready;
      return map.get(id);
    },
    async create(input: NoteInput) {
      await ready;
      const note = makeNote(input, now());
      map.set(note.id, note);
      await persist();
      return note;
    },
    async update(id, patch: NotePatch) {
      await ready;
      const previous = map.get(id);
      if (!previous) throw new Error(`Note not found: ${id}`);
      const next = applyPatch(previous, patch, now());
      map.set(id, next);
      await persist();
      return next;
    },
    async remove(id) {
      await ready;
      map.delete(id);
      await persist();
    },
  };
}
