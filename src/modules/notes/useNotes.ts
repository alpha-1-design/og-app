import { useCallback, useEffect, useRef, useState } from 'react';
import type { OgItem } from '../../types/OgItem';
import { applyPatch } from './notesUtils';
import type { NoteInput, NotePatch, NotesDataSource } from './notes.types';

export interface NotesApi {
  items: OgItem[];
  loading: boolean;
  error: string | null;
  saving: boolean;
  savedAt: number | null;
  reload: () => Promise<void>;
  flush: () => Promise<void>;
  createNote: (input: NoteInput) => Promise<OgItem | null>;
  saveNote: (id: string, patch: NotePatch) => void;
  removeNote: (id: string) => void;
  restoreNote: (id: string) => void;
  destroyNote: (id: string) => Promise<void>;
  togglePin: (id: string, pinned?: boolean) => void;
  bulkPin: (ids: string[], pinned: boolean) => void;
  bulkTrash: (ids: string[]) => void;
}

export function useNotes(dataSource: NotesDataSource): NotesApi {
  const [items, setItems] = useState<OgItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const pending = useRef(new Map<string, NotePatch>());

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setItems(await dataSource.list());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load notes');
    } finally {
      setLoading(false);
    }
  }, [dataSource]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const persist = useCallback(
    async (id: string) => {
      const patch = pending.current.get(id);
      if (!patch) return;
      pending.current.delete(id);
      setSaving(true);
      try {
        const next = await dataSource.update(id, patch);
        setItems((current) => current.map((item) => (item.id === id ? next : item)));
        setSavedAt(Date.now());
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Could not save note');
      } finally {
        setSaving(false);
      }
    },
    [dataSource],
  );

  const flush = useCallback(async () => {
    await Promise.all([...pending.current.keys()].map((id) => persist(id)));
  }, [persist]);

  useEffect(() => {
    const stash = timers.current;
    return () => stash.forEach((timer) => clearTimeout(timer));
  }, []);

  const applyLocal = useCallback((id: string, patch: NotePatch) => {
    setItems((current) =>
      current.map((item) => (item.id === id ? applyPatch(item, patch) : item)),
    );
  }, []);

  const saveNote = useCallback(
    (id: string, patch: NotePatch) => {
      // Merge with any not-yet-persisted patch for this note. Multiple fields
      // (title, body, tags, pin) are often edited within one debounce window;
      // replacing would silently drop earlier edits.
      pending.current.set(id, { ...(pending.current.get(id) ?? {}), ...patch });
      applyLocal(id, patch);
      setSaving(true);
      const existing = timers.current.get(id);
      if (existing) clearTimeout(existing);
      timers.current.set(
        id,
        setTimeout(() => {
          timers.current.delete(id);
          void persist(id);
        }, 300),
      );
    },
    [applyLocal, persist],
  );

  const createNote = useCallback(
    async (input: NoteInput) => {
      try {
        const note = await dataSource.create(input);
        setItems((current) => [note, ...current]);
        return note;
      } catch (cause) {
        // A failed create/import must surface instead of dying as an
        // unhandled rejection with no feedback.
        setError(cause instanceof Error ? cause.message : 'Could not create the note');
        return null;
      }
    },
    [dataSource],
  );

  const removeNote = useCallback(
    (id: string) => {
      saveNote(id, { hidden: true, metadata: { deletedAt: Date.now() } });
    },
    [saveNote],
  );

  const restoreNote = useCallback(
    (id: string) => {
      saveNote(id, { hidden: false, metadata: { deletedAt: null } });
    },
    [saveNote],
  );

  const destroyNote = useCallback(
    async (id: string) => {
      pending.current.delete(id);
      const timer = timers.current.get(id);
      if (timer) clearTimeout(timer);
      setItems((current) => current.filter((item) => item.id !== id));
      await dataSource.remove(id);
    },
    [dataSource],
  );

  const togglePin = useCallback(
    (id: string, pinned?: boolean) => {
      const item = items.find((candidate) => candidate.id === id);
      if (!item) return;
      saveNote(id, { pinned: pinned ?? !item.flags.pinned });
    },
    [items, saveNote],
  );

  const bulkPin = useCallback(
    (ids: string[], pinned: boolean) => {
      ids.forEach((id) => saveNote(id, { pinned }));
    },
    [saveNote],
  );

  const bulkTrash = useCallback(
    (ids: string[]) => {
      ids.forEach((id) => removeNote(id));
    },
    [removeNote],
  );

  return {
    items,
    loading,
    error,
    saving,
    savedAt,
    reload,
    flush,
    createNote,
    saveNote,
    removeNote,
    restoreNote,
    destroyNote,
    togglePin,
    bulkPin,
    bulkTrash,
  };
}
