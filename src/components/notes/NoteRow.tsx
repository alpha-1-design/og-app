import { clsx } from 'clsx';
import { ListChecks, MoreVertical, Pin, RotateCcw, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { OgItem } from '../../types/OgItem';
import { bodyOf, highlightParts, noteExcerpt, openTaskCount, relativeDate } from '../../modules/notes/notesUtils';
import { useBackClose } from '../../services/backNavigation';
import { IconButton } from './IconButton';

interface NoteRowProps {
  item: OgItem;
  query: string;
  selected: boolean;
  bulkSelected: boolean;
  selectionMode: boolean;
  trash: boolean;
  onOpen: () => void;
  onTogglePin: () => void;
  onDelete: () => void;
  onRestore: () => void;
  onDestroy: () => void;
  onToggleSelect: () => void;
}

/** Matches the crease + drop timing of `.og-fold` in globals.css. */
const FOLD_MS = 650;

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function NoteRow({
  item,
  query,
  selected,
  bulkSelected,
  selectionMode,
  trash,
  onOpen,
  onTogglePin,
  onDelete,
  onRestore,
  onDestroy,
  onToggleSelect,
}: NoteRowProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmDestroy, setConfirmDestroy] = useState(false);
  const [fold, setFold] = useState<{ height: number; ms: number } | null>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const foldTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressed = useRef(false);

  useEffect(() => () => {
    if (foldTimer.current) clearTimeout(foldTimer.current);
    if (pressTimer.current) clearTimeout(pressTimer.current);
  }, []);

  const startPress = () => {
    longPressed.current = false;
    pressTimer.current = setTimeout(() => {
      longPressed.current = true;
      onToggleSelect();
    }, 500);
  };
  const cancelPress = () => {
    if (pressTimer.current) clearTimeout(pressTimer.current);
  };

  useEffect(() => {
    if (!confirmDestroy) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setConfirmDestroy(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmDestroy]);

  // Back closes the destroy confirmation instead of navigating beneath it.
  useBackClose(() => setConfirmDestroy(false), confirmDestroy);

  /** Deleting folds the note like a sheet of paper before it leaves for OG Trash. */
  const deleteWithFold = () => {
    setMenuOpen(false);
    if (fold) return;
    const ms = prefersReducedMotion() ? 0 : FOLD_MS;
    setFold({ height: rowRef.current?.offsetHeight ?? 0, ms });
    foldTimer.current = setTimeout(onDelete, ms);
  };

  const tasks = openTaskCount(bodyOf(item));
  const snippetText = noteExcerpt(bodyOf(item), item.title);
  const highlighted = highlightParts(snippetText, query);

  const row = (
    <div
      ref={rowRef}
      inert={fold ? true : undefined}
      aria-hidden={fold ? true : undefined}
      className={clsx(
        'group relative flex items-start gap-3 border-b border-[var(--og-border)] px-4 py-2.5 transition-colors',
        selected || bulkSelected ? 'bg-[var(--og-selected)]' : 'hover:bg-[var(--og-hover)]',
        fold && 'pointer-events-none',
      )}
    >
      <button
        type="button"
        aria-current={selected ? 'page' : undefined}
        aria-pressed={selectionMode ? bulkSelected : undefined}
        onClick={(event) => {
          if (event.metaKey || event.ctrlKey || selectionMode) {
            onToggleSelect();
            return;
          }
          if (longPressed.current) {
            event.preventDefault();
            return;
          }
          onOpen();
        }}
        onPointerDown={startPress}
        onPointerUp={cancelPress}
        onPointerLeave={cancelPress}
        onContextMenu={(event) => {
          event.preventDefault();
          onToggleSelect();
        }}
        className="flex min-w-0 flex-1 items-start gap-3 text-left"
      >
        <span
          className={clsx(
            'mt-0.5 flex h-5 w-5 flex-none items-center justify-center rounded-[var(--r-sm)] border transition-colors',
            bulkSelected
              ? 'border-[var(--og-accent)] bg-[var(--og-accent)] text-white'
              : 'border-transparent text-transparent',
          )}
          aria-hidden
        >
          ✓
        </span>

        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            {item.flags.pinned && (
              <Pin size={12} className="flex-none text-[var(--og-accent)]" fill="currentColor" aria-label="Pinned" />
            )}
            <span className="truncate text-sm font-medium text-[var(--og-text)]">{item.title}</span>
          </span>
          {snippetText && (
            <span className="mt-0.5 line-clamp-2 block text-xs leading-5 text-[var(--og-muted)]">
              {highlighted.map((part, index) =>
                part.match ? <mark key={index}>{part.text}</mark> : <span key={index}>{part.text}</span>,
              )}
            </span>
          )}
          <span className="mt-1 flex items-center gap-2">
            {item.tags.slice(0, 3).map((tag) => (
              <span key={tag} className="font-mono text-[10px] text-[var(--og-accent-ink)]">
                #{tag}
              </span>
            ))}
            {item.tags.length > 3 && (
              <span className="font-mono text-[10px] text-[var(--og-muted-2)]">+{item.tags.length - 3}</span>
            )}
            {tasks > 0 && (
              <span className="inline-flex items-center gap-0.5 font-mono text-[10px] text-[var(--og-muted)]">
                <ListChecks size={11} />
                {tasks}
              </span>
            )}
            <span className="ml-auto font-mono text-[10px] text-[var(--og-muted-2)]">
              {trash ? 'deleted' : `Edited ${relativeDate(item.modifiedAt)}`}
            </span>
          </span>
        </span>
      </button>
      <span className="relative flex flex-none items-center">
        {trash ? (
          <IconButton label="Restore note" icon={<RotateCcw size={16} />} size="sm" onClick={onRestore} />
        ) : (
          <IconButton
            label={item.flags.pinned ? 'Unpin note' : 'Pin note'}
            icon={<Pin size={16} fill={item.flags.pinned ? 'currentColor' : 'none'} />}
            size="sm"
            active={item.flags.pinned}
            toggle
            onClick={onTogglePin}
          />
        )}
        <div className="relative">
          <IconButton
            label="More actions"
            icon={<MoreVertical size={16} />}
            size="sm"
            onClick={() => setMenuOpen((open) => !open)}
          />
          {menuOpen && !fold && (
            <>
              <button
                type="button"
                aria-label="Close menu"
                className="fixed inset-0 z-10 cursor-default"
                onClick={(event) => {
                  event.stopPropagation();
                  setMenuOpen(false);
                }}
              />
              <div className="og-pop absolute right-0 z-20 mt-1 w-40 overflow-hidden rounded-[var(--r-md)] border border-[var(--og-border)] bg-[var(--og-surface)] py-1 shadow-[var(--og-shadow)]">
                {trash ? (
                  <>
                    <button type="button" className="menu-item" onClick={() => { setMenuOpen(false); onRestore(); }}>
                      Restore
                    </button>
                    <button type="button" className="menu-item text-[var(--og-danger)]" onClick={() => { setMenuOpen(false); setConfirmDestroy(true); }}>
                      <Trash2 size={13} /> Delete forever
                    </button>
                  </>
                ) : (
                  <>
                    <button type="button" className="menu-item" onClick={() => { setMenuOpen(false); onOpen(); }}>
                      Open
                    </button>
                    <button type="button" className="menu-item" onClick={() => { setMenuOpen(false); onTogglePin(); }}>
                      <Pin size={13} /> {item.flags.pinned ? 'Unpin' : 'Pin'}
                    </button>
                    <button type="button" className="menu-item text-[var(--og-danger)]" onClick={deleteWithFold}>
                      <Trash2 size={13} /> Delete
                    </button>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </span>
      {confirmDestroy && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/55 p-4" onClick={() => setConfirmDestroy(false)}>
          <section
            role="alertdialog"
            aria-modal="true"
            aria-labelledby={`destroy-title-${item.id}`}
            aria-describedby={`destroy-description-${item.id}`}
            className="w-full max-w-sm rounded-2xl border border-[var(--og-border)] bg-[var(--og-surface)] p-5 shadow-[var(--og-shadow)]"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 id={`destroy-title-${item.id}`} className="text-base font-semibold text-[var(--og-text)]">Delete this note forever?</h2>
            <p id={`destroy-description-${item.id}`} className="mt-2 text-sm text-[var(--og-muted)]">
              “{item.title || 'Untitled note'}” will be permanently deleted and cannot be restored.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" autoFocus onClick={() => setConfirmDestroy(false)} className="min-h-11 rounded-lg border border-[var(--og-border)] px-4 text-sm hover:bg-[var(--og-hover)]">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => { setConfirmDestroy(false); onDestroy(); }}
                className="min-h-11 rounded-lg bg-[var(--og-danger)] px-4 text-sm font-medium text-white hover:opacity-90"
              >
                Delete permanently
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );

  if (!fold) return row;

  return (
    <div
      data-note-fold="true"
      aria-hidden="true"
      className="og-fold"
      style={{ height: fold.height, ['--fold-height' as string]: `${fold.height}px` }}
    >
      <div className="og-fold-stage">
        <div className="og-fold-half og-fold-half--bottom">{row}</div>
        <div className="og-fold-shade" />
        <div className="og-fold-half og-fold-half--top">
          <div className="og-fold-flap">
            <div className="og-fold-face">{row}</div>
            <div className="og-fold-back" />
          </div>
        </div>
      </div>
    </div>
  );
}
