import type { DatabaseApi } from '../../platform';
import { getPlatform } from '../../platform/runtime';
import { useLibraryStore } from '../../store/useLibraryStore';
import type { OgItem } from '../../types/OgItem';
import { applyPatch, makeNote } from './notesUtils';
import { WELCOME_BODY } from './notesDataSource';
import type { NoteInput, NotePatch, NotesDataSource } from './notes.types';

const META_STORE = 'library-metadata';
const NOTES_SEEDED_ID = 'notes-seeded';

interface SeedRecord {
  id: string;
  seeded: boolean;
}

export function createLibraryNotesDataSource(
  store: typeof useLibraryStore = useLibraryStore,
  database: DatabaseApi = getPlatform().database,
): NotesDataSource {
  async function loadNotes(): Promise<OgItem[]> {
    await store.getState().initialize();
    let notes = store.getState().items.filter((item) => item.kind === 'note' && !item.flags.vault);
    const seed = await database.get<SeedRecord>(META_STORE, NOTES_SEEDED_ID);

    if (!seed?.seeded) {
      // Claim the seed before writing it, so two cold starts cannot both create
      // the welcome note and leave duplicates in the library.
      await database.put(META_STORE, { id: NOTES_SEEDED_ID, seeded: true });
      if (notes.length === 0) {
        const welcome = makeNote({ body: WELCOME_BODY });
        await store.getState().upsertItem(welcome);
        notes = [welcome];
      }
    }

    return notes;
  }

  async function findNote(id: string): Promise<OgItem | undefined> {
    await store.getState().initialize();
    return store.getState().items.find((item) => item.id === id && item.kind === 'note' && !item.flags.vault);
  }

  return {
    list: loadNotes,
    get: findNote,
    async create(input: NoteInput) {
      await store.getState().initialize();
      const note = makeNote(input);
      await store.getState().upsertItem(note);
      return note;
    },
    async update(id: string, patch: NotePatch) {
      const note = await findNote(id);
      if (!note) throw new Error(`Note not found: ${id}`);
      const updated = applyPatch(note, patch);
      await store.getState().upsertItem(updated);
      return updated;
    },
    async remove(id: string) {
      if (await findNote(id)) await store.getState().removeItem(id);
    },
  };
}
