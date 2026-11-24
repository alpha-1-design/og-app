import { clsx } from 'clsx';
import { Plus, StickyNote } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useBackClose } from '../../services/backNavigation';
import './notes.css';
import { CaptureSheet, type CaptureDestination } from '../../components/notes/CaptureSheet';
import { EmptyState } from '../../components/notes/EmptyState';
import { NotesList } from '../../components/notes/NotesList';
import { NoteEditor } from '../../components/notes/NoteEditor';
import { NoteReminderBanner } from '../../components/notes/NoteReminderBanner';
import { ShortcutCheatSheet } from '../../components/notes/ShortcutCheatSheet';
import { Toast } from '../../components/notes/Toast';
import { useMediaQuery } from '../../components/notes/useMediaQuery';
import type { Stroke } from '../../services/whiteboardGeometry';
import type { OgItem } from '../../types/OgItem';
import { getPlatform } from '../../platform/runtime';
import { useShareStore } from '../../store/useShareStore';
import { useChromeStore } from '../../store/useChromeStore';
import { normalizeAlarmSound } from '../../services/alarmTone';
import {
  cancelReminderForNote,
  clearDismissal,
  dismissNote,
  initReminderNotifications,
  startReminderWatcher,
  syncReminderNotifications,
} from '../../services/reminders';
import {
  bodyOf,
  dailyKey,
  dailyLabel,
  dailyTemplate,
  filterNotes,
  findBacklinks,
  findDaily,
  isTrashed,
  sortNotes,
  tagCounts as computeTagCounts,
} from './notesUtils';
import { createLibraryNotesDataSource } from './libraryNotesDataSource';
import { useNotes } from './useNotes';
import type { FocusScope, NoteSort, NotesModuleProps, ToastMessage } from './notes.types';

function EditorEmpty({ onNew, onCapture }: { onNew: () => void; onCapture: () => void }) {
  return (
    <EmptyState
      icon={<StickyNote size={26} />}
      title="No note selected"
      body="Pick a note from the list, start a new one, or capture a thought."
    >
      <button type="button" className="btn-primary" onClick={onNew}>
        <Plus size={14} /> New note
      </button>
      <button type="button" className="btn-secondary" onClick={onCapture}>
        Quick capture
      </button>
    </EmptyState>
  );
}

export function NotesModule({ dataSource, initialNoteId, onItemOpened, className }: NotesModuleProps) {
  const [defaultSource] = useState(() => createLibraryNotesDataSource());
  const source = dataSource ?? defaultSource;
  const notes = useNotes(source);
  const {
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
  } = notes;

  const [selectedId, setSelectedId] = useState<string | null>(initialNoteId ?? null);
  const openedInitialNoteId = useRef<string | null>(null);
  const [sketchNoteId, setSketchNoteId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<NoteSort>('edited');
  const [filter, setFilter] = useState<'all' | 'trash'>('all');
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [selection, setSelection] = useState<Set<string>>(new Set());
  const [pinnedOpen, setPinnedOpen] = useState(true);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [cheatOpen, setCheatOpen] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [focusScope, setFocusScope] = useState<FocusScope>('paragraph');
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [firingReminders, setFiringReminders] = useState<OgItem[]>([]);
  const searchRef = useRef<HTMLInputElement>(null);
  const toastId = useRef(0);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const firingRef = useRef(firingReminders);
  firingRef.current = firingReminders;
  const compact = useMediaQuery('(max-width: 839px)');
  const noteEditorOpen = compact && selectedId !== null;
  const setChromeNoteEditorOpen = useChromeStore((state) => state.setNoteEditorOpen);
  useEffect(() => {
    setChromeNoteEditorOpen(noteEditorOpen);
    return () => setChromeNoteEditorOpen(false);
  }, [noteEditorOpen, setChromeNoteEditorOpen]);
  useBackClose(() => setSelectedId(null), noteEditorOpen);

  const showToast = useCallback((text: string, actionLabel?: string, onAction?: () => void) => {
    toastId.current += 1;
    setToast({ id: toastId.current, text, actionLabel, onAction });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(
    () =>
      startReminderWatcher(
        () => itemsRef.current,
        (note) => {
          setFiringReminders((current) =>
            current.some((entry) => entry.id === note.id) ? current : [...current, note],
          );
          void getPlatform()
            .alarm.start({
              uri: normalizeAlarmSound(note.metadata.alarmSoundUri),
              title: note.title.trim() || 'Untitled note',
            })
            .catch(() => undefined);
        },
      ),
    [],
  );

  // A reminder answered natively (app closed) should not leave a stale banner behind.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      const isSounding = getPlatform().alarm.isSounding;
      if (!isSounding) return;
      void isSounding()
        .then((sounding) => {
          if (sounding) return;
          for (const note of firingRef.current) dismissNote(note.id);
          setFiringReminders([]);
        })
        .catch(() => undefined);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  useEffect(
    () =>
      initReminderNotifications({
        onSnooze: (id, at) => saveNote(id, { metadata: { reminderAt: at } }),
      }),
    [saveNote],
  );

  useEffect(() => {
    if (!loading) syncReminderNotifications(items);
  }, [items, loading]);

  useEffect(() => () => {
    void flush();
  }, [flush]);

  const active = useMemo(() => items.filter((item) => !isTrashed(item)), [items]);
  const trashed = useMemo(() => items.filter(isTrashed), [items]);

  const filtered = useMemo(() => {
    const byQuery = filterNotes(active, query);
    return tagFilter ? byQuery.filter((item) => item.tags.includes(tagFilter)) : byQuery;
  }, [active, query, tagFilter]);

  const isFiltering = query.trim() !== '' || tagFilter !== null;

  const sorted = useMemo(() => {
    const list = sortNotes(filtered, sort);
    if (!isFiltering) return list;
    return [...list].sort((a, b) => Number(b.flags.pinned) - Number(a.flags.pinned));
  }, [filtered, sort, isFiltering]);

  const pinned = useMemo(
    () => (isFiltering ? [] : sorted.filter((item) => item.flags.pinned)),
    [sorted, isFiltering],
  );
  const unpinned = useMemo(
    () => (isFiltering ? sorted : sorted.filter((item) => !item.flags.pinned)),
    [sorted, isFiltering],
  );
  const trashItems = useMemo(() => sortNotes(trashed, sort), [trashed, sort]);
  const displayed = filter === 'trash' ? trashItems : unpinned;

  const tags = useMemo(() => computeTagCounts(active), [active]);
  const suggestedTags = useMemo(
    () =>
      tags
        .filter((entry) => !query || entry.tag.toLowerCase().includes(query.toLowerCase()))
        .slice(0, 3)
        .map((entry) => entry.tag),
    [tags, query],
  );
  const allTags = useMemo(
    () => [...new Set(items.flatMap((item) => item.tags))].sort((a, b) => a.localeCompare(b)),
    [items],
  );
  const selectedItem = items.find((item) => item.id === selectedId) ?? null;
  useEffect(() => {
    if (!initialNoteId || openedInitialNoteId.current === initialNoteId) return;
    const note = items.find((item) => item.id === initialNoteId && item.kind === 'note' && !isTrashed(item));
    if (!note) return;
    openedInitialNoteId.current = initialNoteId;
    setFilter('all');
    setTagFilter(null);
    setSelectedId(note.id);
    onItemOpened?.();
  }, [initialNoteId, items, onItemOpened]);
  const backlinks = useMemo(
    () => (selectedItem ? findBacklinks(items, selectedItem) : []),
    [items, selectedItem],
  );

  const destinations: CaptureDestination[] = useMemo(() => {
    const recent = [...active].sort((a, b) => b.modifiedAt - a.modifiedAt).slice(0, 3);
    return [
      { id: 'inbox', label: 'Inbox', icon: 'inbox' },
      { id: 'daily', label: 'Daily', icon: 'daily' },
      ...recent.map((item) => ({ id: `note:${item.id}`, label: item.title, icon: 'note' as const })),
    ];
  }, [active]);

  const clearSelection = useCallback(() => setSelection(new Set()), []);

  const toggleSelect = useCallback((id: string) => {
    setSelection((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleSelect = useCallback(
    (item: OgItem) => {
      if (selection.size > 0) {
        toggleSelect(item.id);
        return;
      }
      setSelectedId(item.id);
      onItemOpened?.();
    },
    [onItemOpened, selection.size, toggleSelect],
  );

  const handleNewNote = useCallback(async () => {
    const note = await createNote({ body: '' });
    if (!note) return;
    setFilter('all');
    setTagFilter(null);
    setSelection(new Set());
    setSelectedId(note.id);
  }, [createNote]);

  const handleNewSketch = useCallback(async () => {
    const note = await createNote({ title: 'Sketch', body: '' });
    if (!note) return;
    setFilter('all');
    setTagFilter(null);
    setSelection(new Set());
    setSelectedId(note.id);
    setSketchNoteId(note.id);
  }, [createNote]);

  const handleClearSearch = useCallback(() => {
    setQuery('');
    setTagFilter(null);
  }, []);

  const handleFilterChange = useCallback((next: 'all' | 'trash') => {
    setFilter(next);
    setTagFilter(null);
    setSelection(new Set());
  }, []);

  const handleTagFilter = useCallback((tag: string | null) => {
    setTagFilter(tag);
    setSelection(new Set());
  }, []);

  const handleTagClick = useCallback(
    (tag: string) => {
      setFilter('all');
      setTagFilter(null);
      setQuery(`#${tag}`);
      if (compact) setSelectedId(null);
    },
    [compact],
  );

  const handleCreateFromQuery = useCallback(async () => {
    const title = query.trim();
    if (!title) return;
    const note = await createNote({ title, body: '' });
    if (!note) return;
    setQuery('');
    setTagFilter(null);
    setFilter('all');
    setSelectedId(note.id);
  }, [query, createNote]);

  const handleTogglePin = useCallback(
    (item: OgItem) => {
      togglePin(item.id);
    },
    [togglePin],
  );

  const handleDelete = useCallback(
    (item: OgItem) => {
      removeNote(item.id);
      if (selectedId === item.id) setSelectedId(null);
      showToast('Note moved to Trash', 'Undo', () => restoreNote(item.id));
    },
    [removeNote, restoreNote, selectedId, showToast],
  );

  const handleRestore = useCallback(
    (item: OgItem) => {
      restoreNote(item.id);
      showToast('Note restored');
    },
    [restoreNote, showToast],
  );

  const handleDestroy = useCallback(
    async (item: OgItem) => {
      await destroyNote(item.id);
      if (selectedId === item.id) setSelectedId(null);
      showToast('Note deleted forever');
    },
    [destroyNote, selectedId, showToast],
  );

  const handleBulkPin = useCallback(
    (pinnedValue: boolean) => {
      bulkPin([...selection], pinnedValue);
      clearSelection();
    },
    [bulkPin, selection, clearSelection],
  );

  const handleBulkDelete = useCallback(() => {
    const ids = [...selection];
    bulkTrash(ids);
    clearSelection();
    showToast(`${ids.length} note${ids.length === 1 ? '' : 's'} moved to Trash`);
  }, [bulkTrash, selection, clearSelection, showToast]);

  const handleOpenWiki = useCallback(
    async (title: string) => {
      const trimmed = title.trim();
      if (!trimmed) return;
      const existing = items.find((item) => item.title.toLowerCase() === trimmed.toLowerCase());
      if (existing) {
        setSelectedId(existing.id);
        return;
      }
      const note = await createNote({ title: trimmed, body: '' });
      if (!note) return;
      setSelectedId(note.id);
    },
    [items, createNote],
  );

  const handleDaily = useCallback(async () => {
    const key = dailyKey();
    const label = dailyLabel();
    const existing = findDaily(items, key);
    if (existing) {
      setSelectedId(existing.id);
      return;
    }
    const note = await createNote({
      title: label,
      body: dailyTemplate(label),
      metadata: { dailyDate: key },
    });
    if (!note) return;
    setSelectedId(note.id);
  }, [items, createNote]);

  const handleExport = useCallback(() => {
    if (!selectedItem) return;
    const body = bodyOf(selectedItem);
    const url = URL.createObjectURL(new Blob([body], { type: 'text/markdown' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${selectedItem.title || 'note'}.md`;
    anchor.click();
    URL.revokeObjectURL(url);
  }, [selectedItem]);

  const handleCaptureSave = useCallback(
    async (text: string, destinationId: string) => {
      if (destinationId === 'daily') {
        const key = dailyKey();
        const label = dailyLabel();
        const existing = findDaily(items, key);
        if (existing) {
          const body = bodyOf(existing);
          saveNote(existing.id, { body: `${body}${body.endsWith('\n') || !body ? '' : '\n\n'}${text}` });
          setSelectedId(existing.id);
          showToast('Added to today’s note', 'Open', () => setSelectedId(existing.id));
          return;
        }
        const note = await createNote({
          title: label,
          body: `${dailyTemplate(label)}${text}`,
          metadata: { dailyDate: key },
        });
        if (!note) return;
        setSelectedId(note.id);
        showToast('Daily note created', 'Open', () => setSelectedId(note.id));
        return;
      }

      if (destinationId.startsWith('note:')) {
        const id = destinationId.slice(5);
        const target = items.find((item) => item.id === id);
        if (target) {
          const body = bodyOf(target);
          saveNote(id, { body: `${body}${body.endsWith('\n') || !body ? '' : '\n\n'}${text}` });
          setSelectedId(id);
          showToast('Appended to note', 'Open', () => setSelectedId(id));
          return;
        }
      }

      const note = await createNote({ body: text });
      if (!note) return;
      setSelectedId(note.id);
      showToast('Saved to Inbox', 'Open', () => setSelectedId(note.id));
    },
    [items, createNote, saveNote, showToast],
  );

  const handleImport = useCallback(
    async (files: FileList) => {
      const imported = await Promise.all(
        Array.from(files).map(async (file) => ({
          title: file.name.replace(/\.[^.]+$/, ''),
          body: await file.text(),
        })),
      );
      for (const note of imported) await createNote(note);
      showToast(`Imported ${imported.length} note${imported.length === 1 ? '' : 's'}`);
    },
    [createNote, showToast],
  );

  const handleTogglePinSelected = useCallback(() => {
    if (selectedId) togglePin(selectedId);
  }, [selectedId, togglePin]);

  const handleOpenReminder = useCallback((note: OgItem) => {
    void getPlatform().alarm.stop().catch(() => undefined);
    setFiringReminders((current) => current.filter((entry) => entry.id !== note.id));
    setSelectedId(note.id);
  }, []);

  const handleDismissReminder = useCallback((note: OgItem) => {
    void getPlatform().alarm.stop().catch(() => undefined);
    dismissNote(note.id);
    cancelReminderForNote(note.id);
    setFiringReminders((current) => current.filter((entry) => entry.id !== note.id));
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      const target = event.target as HTMLElement | null;
      const typing =
        target instanceof HTMLElement &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      const mod = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();

      if (mod && key === 'n') {
        event.preventDefault();
        void handleNewNote();
        return;
      }
      if (mod && key === 'p' && selectedId) {
        event.preventDefault();
        handleTogglePinSelected();
        return;
      }
      if (mod && key === 'd' && !event.shiftKey) {
        event.preventDefault();
        setFocusMode((current) => !current);
        return;
      }
      if (mod && key === 'k' && !typing) {
        event.preventDefault();
        searchRef.current?.focus();
        return;
      }
      if (event.key === '?' && !typing && !mod) {
        event.preventDefault();
        setCheatOpen((current) => !current);
        return;
      }
      if (event.key === 'Escape') {
        if (cheatOpen) {
          setCheatOpen(false);
          return;
        }
        if (captureOpen) return;
        if (focusMode) {
          setFocusMode(false);
          return;
        }
        if (selection.size > 0) {
          clearSelection();
          return;
        }
        if (query || tagFilter) {
          handleClearSearch();
          return;
        }
        if (selectedId && compact) setSelectedId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    cheatOpen,
    captureOpen,
    focusMode,
    selection.size,
    query,
    tagFilter,
    selectedId,
    compact,
    handleNewNote,
    handleTogglePinSelected,
    handleClearSearch,
    clearSelection,
  ]);

  return (
    <div className={clsx('og-notes flex h-full flex-col overflow-hidden', className)}>
      <div className="flex min-h-0 flex-1">
        <aside
          className={clsx(
            'w-full flex-col border-r border-[var(--og-border)] md:w-[300px] md:flex-none',
            focusMode ? 'hidden' : compact && selectedId ? 'hidden md:flex' : 'flex',
          )}
        >
          <NotesList
            items={displayed}
            pinned={filter === 'all' ? pinned : []}
            query={query}
            sort={sort}
            filter={filter}
            selectedId={selectedId}
            selection={selection}
            loading={loading}
            trashCount={trashed.length}
            tagCounts={tags}
            tagFilter={tagFilter}
            isFiltering={isFiltering}
            pinnedOpen={pinnedOpen}
            suggestedTags={suggestedTags}
            searchInputRef={searchRef}
            onQueryChange={setQuery}
            onSortChange={setSort}
            onSelect={handleSelect}
            onTogglePin={handleTogglePin}
            onDelete={handleDelete}
            onRestore={handleRestore}
            onDestroy={handleDestroy}
            onToggleSelect={(item) => toggleSelect(item.id)}
            onNewNote={() => void handleNewNote()}
            onNewSketch={() => void handleNewSketch()}
            onCapture={() => setCaptureOpen(true)}
            onImport={handleImport}
            onFilterChange={handleFilterChange}
            onTagFilter={handleTagFilter}
            onClearSearch={handleClearSearch}
            onCreateFromQuery={() => void handleCreateFromQuery()}
            onBulkPin={handleBulkPin}
            onBulkDelete={handleBulkDelete}
            onClearSelection={clearSelection}
            onTogglePinned={() => setPinnedOpen((open) => !open)}
          />
        </aside>
        <section className={clsx('min-w-0 flex-1 flex-col', selectedId ? 'flex' : 'hidden md:flex')}>
          {selectedItem ? (
            <NoteEditor
              key={selectedItem.id}
              item={selectedItem}
              allTags={allTags}
              startInSketch={sketchNoteId === selectedItem.id}
              saving={saving}
              savedAt={savedAt}
              focusMode={focusMode}
              focusScope={focusScope}
              compact={compact}
              onScopeChange={setFocusScope}
              onToggleFocus={() => setFocusMode((current) => !current)}
              onChangeBody={(body) => saveNote(selectedItem.id, { body })}
              onChangeTitle={(title) => saveNote(selectedItem.id, { title })}
              onChangeBackground={(background) => saveNote(selectedItem.id, { metadata: { background } })}
              onChangeAttachments={(attachments) => saveNote(selectedItem.id, { metadata: { attachments } })}
              drawing={Array.isArray(selectedItem.metadata.drawing) ? (selectedItem.metadata.drawing as Stroke[]) : []}
              onChangeDrawing={(strokes) => saveNote(selectedItem.id, { metadata: { drawing: strokes } })}
              onChangeReminder={(at) => {
                saveNote(selectedItem.id, { metadata: { reminderAt: at } });
                if (at !== undefined) clearDismissal(selectedItem.id);
              }}
              onChangeAlarmSound={(sound) =>
                saveNote(selectedItem.id, {
                  metadata: {
                    alarmSoundUri: sound?.uri ?? null,
                    alarmSoundFile: sound?.file ?? null,
                    alarmSoundStart: sound?.start ?? null,
                    alarmSoundEnd: sound?.end ?? null,
                  },
                })
              }
              onShare={() => {
                if (selectedItem) useShareStore.getState().open(selectedItem);
              }}
              onTogglePin={handleTogglePinSelected}
              onDelete={() => handleDelete(selectedItem)}
              onTagClick={handleTagClick}
              onOpenWiki={(title) => void handleOpenWiki(title)}
              backlinks={backlinks}
              onOpenBacklink={setSelectedId}
              onDaily={() => void handleDaily()}
              onExport={handleExport}
              onBack={() => setSelectedId(null)}
            />
          ) : (
            <EditorEmpty onNew={() => void handleNewNote()} onCapture={() => setCaptureOpen(true)} />
          )}
        </section>
      </div>

      {error && (
        <div className="flex flex-none items-center gap-3 border-t border-[var(--og-border)] bg-[var(--og-danger-soft)] px-4 py-2 text-sm text-[var(--og-danger)]">
          <span className="flex-1">{error}</span>
          <button type="button" className="font-medium underline" onClick={() => void reload()}>
            Retry
          </button>
        </div>
      )}

      <CaptureSheet
        open={captureOpen}
        destinations={destinations}
        onSave={(text, destinationId) => void handleCaptureSave(text, destinationId)}
        onClose={() => setCaptureOpen(false)}
      />
      <ShortcutCheatSheet open={cheatOpen} onClose={() => setCheatOpen(false)} />

      <NoteReminderBanner
        items={items}
        firing={firingReminders}
        onOpen={handleOpenReminder}
        onDismiss={handleDismissReminder}
      />

      <div className="pointer-events-none fixed bottom-[calc(var(--safe-area-bottom)+5.5rem)] left-1/2 z-40 w-full max-w-md -translate-x-1/2 px-4">
        <Toast toast={toast} onDismiss={() => setToast(null)} />
      </div>
    </div>
  );
}
