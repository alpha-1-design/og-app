import type { ReactNode } from 'react';
import { FileUp, Info, Pencil, Play, Scissors, Trash2 } from 'lucide-react';
import type { OgItem } from '../../types/OgItem';
import { useBackClose } from '../../services/backNavigation';
import { useShareStore } from '../../store/useShareStore';

interface MediaActionsSheetProps {
  item: OgItem;
  onClose: () => void;
  onPlay?: () => void;
  onDetails: () => void;
  onRename?: () => void;
  onTrim?: () => void;
  onDelete?: () => void;
}

/** Long-press actions for a media item, matching the Files screen's sheet. */
export function MediaActionsSheet({ item, onClose, onPlay, onDetails, onRename, onTrim, onDelete }: MediaActionsSheetProps) {
  useBackClose(onClose, true);
  const run = (action: () => void) => () => {
    onClose();
    action();
  };

  return (
    <div className="fixed inset-0 z-50 bg-[var(--scrim)]" role="presentation" onClick={onClose}>
      <section
        role="dialog"
        aria-modal="true"
        aria-label={`Actions for ${item.title || 'item'}`}
        onClick={(event) => event.stopPropagation()}
        className="absolute inset-x-3 bottom-[calc(var(--safe-area-bottom)+12px)] mx-auto max-w-md overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-2 pb-2 shadow-xl"
      >
        <p className="truncate px-3 py-2 text-xs font-medium uppercase tracking-wide text-[var(--muted)]">
          {item.title || 'Untitled item'}
        </p>
        {onPlay && <Row icon={<Play size={17} />} label="Play" onClick={run(onPlay)} accent />}
        <Row icon={<Info size={17} />} label="Details" onClick={run(onDetails)} />
        {item.sourcePath && (
          <Row icon={<FileUp size={17} />} label="Share" onClick={run(() => useShareStore.getState().open(item))} />
        )}
        {onRename && <Row icon={<Pencil size={17} />} label="Rename" onClick={run(onRename)} />}
        {onTrim && <Row icon={<Scissors size={17} />} label="Trim" onClick={run(onTrim)} />}
        {onDelete && <Row icon={<Trash2 size={17} />} label="Delete" onClick={run(onDelete)} danger />}
      </section>
    </div>
  );
}

function Row({ icon, label, onClick, danger = false, accent = false }: {
  icon: ReactNode;
  label: string;
  onClick: () => void;
  danger?: boolean;
  accent?: boolean;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={`flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-sm hover:bg-[var(--hover)] ${
        danger ? 'text-[var(--danger)]' : accent ? 'text-[var(--accent-ink)]' : 'text-[var(--text)]'
      }`}
    >
      <span aria-hidden="true" className={danger ? 'text-[var(--danger)]' : 'text-[var(--muted)]'}>{icon}</span>
      {label}
    </button>
  );
}
