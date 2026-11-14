import { clsx } from 'clsx';
import { ListChecks, MoreVertical, Pin, RotateCcw, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import type { OgItem } from '../../types/OgItem';
import { bodyOf, highlightParts, openTaskCount, relativeDate, snippet } from '../../modules/notes/notesUtils';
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
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressed = useRef(false);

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

  const tasks = openTaskCount(bodyOf(item));
  const snippetText = snippet(bodyOf(item));
  const highlighted = highlightParts(snippetText, query);

  return (
    <div
      className={clsx(
        'group relative flex items-start gap-3 border-b border-[var(--og-border)] px-3 py-2.5 transition-colors',
        selected || bulkSelected ? 'bg-[var(--og-selected)]' : 'hover:bg-[var(--og-hover)]',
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
          {menuOpen && (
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
                    <button type="button" className="menu-item text-[var(--og-danger)]" onClick={() => { setMenuOpen(false); onDestroy(); }}>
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
                    <button type="button" className="menu-item text-[var(--og-danger)]" onClick={() => { setMenuOpen(false); onDelete(); }}>
                      <Trash2 size={13} /> Delete
                    </button>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </span>
    </div>
  );
}
