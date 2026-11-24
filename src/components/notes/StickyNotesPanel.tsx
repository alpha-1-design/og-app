import { clsx } from 'clsx';
import { Pencil, Plus, Sparkles, StickyNote, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import { Sheet } from '../ui/Sheet';
import { applyPatch, makeNote } from '../../modules/notes/notesUtils';
import { useLibraryStore } from '../../store/useLibraryStore';
import {
  analyzeSticky,
  isStickyNote,
  stickyBody,
  stickyColor,
  STICKY_COLORS,
} from '../../services/stickyNotes';
import type { OgItem } from '../../types/OgItem';

interface StickyNotesPanelProps {
  open: boolean;
  onClose: () => void;
}

function excerpt(text: string, max = 120): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

export function StickyNotesPanel({ open, onClose }: StickyNotesPanelProps) {
  const items = useLibraryStore((state) => state.items);
  const initialize = useLibraryStore((state) => state.initialize);
  const upsertItem = useLibraryStore((state) => state.upsertItem);
  const removeItem = useLibraryStore((state) => state.removeItem);
  const [draft, setDraft] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [colorOverride, setColorOverride] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) void initialize().catch(() => undefined);
  }, [open, initialize]);

  useEffect(() => {
    if (open) return;
    setDraft('');
    setEditingId(null);
    setColorOverride(null);
    setError(null);
  }, [open]);

  const stickies = useMemo(
    () => items.filter(isStickyNote).sort((a, b) => b.modifiedAt - a.modifiedAt),
    [items],
  );
  const analysis = useMemo(() => analyzeSticky(draft), [draft]);
  const color = colorOverride ?? analysis.color;
  const filedTags = analysis.tags.filter((tag) => tag !== 'sticky').slice(0, 2);

  const reset = () => {
    setDraft('');
    setEditingId(null);
    setColorOverride(null);
  };

  const save = async () => {
    if (!draft.trim() || saving) return;
    setSaving(true);
    setError(null);
    try {
      const metadata = {
        sticky: true,
        stickyKind: analysis.kind,
        stickyColor: color,
        autoFiled: true,
      };
      const existing = editingId ? items.find((item) => item.id === editingId) : undefined;
      if (existing) {
        await upsertItem(applyPatch(existing, {
          title: analysis.title,
          body: analysis.body,
          tags: analysis.tags,
          pinned: true,
          metadata: { ...existing.metadata, ...metadata },
        }));
      } else {
        await upsertItem(makeNote({
          title: analysis.title,
          body: analysis.body,
          tags: analysis.tags,
          pinned: true,
          metadata,
        }));
      }
      reset();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The sticky note could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  const edit = (item: OgItem) => {
    setEditingId(item.id);
    setDraft(stickyBody(item));
    setColorOverride(stickyColor(item));
    setError(null);
  };

  const remove = async (id: string) => {
    if (editingId === id) reset();
    try {
      await removeItem(id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The sticky note could not be removed.');
    }
  };

  const handleComposerKeys = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      void save();
    }
  };

  if (!open) return null;

  return (
    <Sheet labelledBy="sticky-notes-title" size="screen" onClose={onClose}>
      <div className="sticky top-0 z-10 flex items-start gap-3 border-b border-[var(--border)] bg-[var(--surface)] px-4 pb-3 pt-4 sm:px-6">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-[var(--accent-notes-soft)] text-[var(--accent-notes)]">
          <StickyNote aria-hidden="true" size={20} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="sticky-notes-title" className="text-lg font-semibold tracking-[-0.02em]">Sticky notes</h2>
          <p className="text-xs text-[var(--muted)]">Drop a thought. OG files it while you type.</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close sticky notes"
          className="grid size-11 shrink-0 place-items-center rounded-full text-[var(--muted)] hover:bg-[var(--hover)]"
        >
          <X aria-hidden="true" size={19} />
        </button>
      </div>

      <div className="space-y-5 px-4 py-4 sm:px-6">
        <section aria-label="New sticky note">
          <div
            className="rounded-[20px] p-4 shadow-[0_18px_40px_-24px_rgba(0,0,0,0.55)] transition-colors duration-200"
            style={{ backgroundColor: color }}
          >
            <textarea
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={handleComposerKeys}
              aria-label="Sticky note text"
              placeholder="Call the plumber tomorrow…  #home"
              rows={4}
              className="min-h-28 w-full resize-none bg-transparent text-[15px] leading-relaxed text-[#20211d] outline-none placeholder:text-[#20211d]/50"
            />
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span
                aria-live="polite"
                className="inline-flex min-h-8 items-center gap-1.5 rounded-full bg-black/10 px-2.5 text-xs font-semibold text-[#20211d]"
              >
                <Sparkles aria-hidden="true" size={13} />
                {analysis.label}
                {filedTags.length > 0 && ` · ${filedTags.map((tag) => `#${tag}`).join(' ')}`}
              </span>
              {analysis.kind === 'task' && analysis.tasks > 0 && (
                <span className="inline-flex min-h-8 items-center rounded-full bg-black/10 px-2.5 text-xs font-medium text-[#20211d]">
                  {analysis.tasks} checkbox{analysis.tasks === 1 ? '' : 's'}
                </span>
              )}
              <button
                type="button"
                onClick={() => void save()}
                disabled={!draft.trim() || saving}
                className="ml-auto inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[#20211d] px-4 text-sm font-semibold text-white disabled:opacity-40"
              >
                {editingId ? <Pencil aria-hidden="true" size={15} /> : <Plus aria-hidden="true" size={15} />}
                {saving ? 'Saving…' : editingId ? 'Update' : 'Pin it'}
              </button>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-medium uppercase tracking-wide text-[var(--muted)]">Colour</span>
            {STICKY_COLORS.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-label={`${option.label} sticky colour`}
                aria-pressed={color === option.value}
                onClick={() => setColorOverride(option.value)}
                className={clsx(
                  'size-10 rounded-full border transition-transform',
                  color === option.value ? 'scale-110 border-[var(--text)]' : 'border-black/10',
                )}
                style={{ backgroundColor: option.value }}
              />
            ))}
            {colorOverride && (
              <button type="button" onClick={() => setColorOverride(null)} className="min-h-9 rounded-full px-3 text-xs text-[var(--muted)] underline">
                Use suggested
              </button>
            )}
          </div>
          {error && <p role="alert" className="mt-2 text-xs text-[var(--danger)]">{error}</p>}
        </section>

        <section aria-labelledby="sticky-board-title">
          <div className="mb-2 flex items-baseline justify-between">
            <h3 id="sticky-board-title" className="text-sm font-semibold">Your board</h3>
            <span className="text-xs text-[var(--muted)]">{stickies.length} pinned</span>
          </div>
          {stickies.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[var(--border)] px-4 py-8 text-center text-sm text-[var(--muted)]">
              Your first note will appear here, already sorted.
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {stickies.map((item) => (
                <article
                  key={item.id}
                  className="relative flex min-h-36 flex-col rounded-2xl p-4 shadow-[0_12px_28px_-20px_rgba(0,0,0,0.5)]"
                  style={{ backgroundColor: stickyColor(item) }}
                >
                  <button type="button" onClick={() => edit(item)} className="min-w-0 flex-1 text-left">
                    <span className="block truncate text-sm font-bold text-[#20211d]">{item.title}</span>
                    <span className="mt-1.5 line-clamp-4 block text-xs leading-relaxed text-[#20211d]/80">
                      {excerpt(stickyBody(item))}
                    </span>
                  </button>
                  <div className="mt-3 flex items-center gap-1.5">
                    <span className="rounded-full bg-black/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#20211d]">
                      {String(item.metadata.stickyKind ?? 'note')}
                    </span>
                    <button
                      type="button"
                      onClick={() => edit(item)}
                      aria-label={`Edit ${item.title}`}
                      className="ml-auto grid size-9 place-items-center rounded-lg text-[#20211d] hover:bg-black/10"
                    >
                      <Pencil aria-hidden="true" size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => void remove(item.id)}
                      aria-label={`Delete ${item.title}`}
                      className="grid size-9 place-items-center rounded-lg text-[#20211d] hover:bg-black/10"
                    >
                      <Trash2 aria-hidden="true" size={14} />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </Sheet>
  );
}
