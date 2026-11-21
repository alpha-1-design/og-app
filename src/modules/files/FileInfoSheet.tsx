import { useState } from 'react';
import { ExternalLink, FileUp, X } from 'lucide-react';
import type { OgItem } from '../../types/OgItem';
import { deviceScanner } from '../../platform/capacitor/deviceScanner';
import { getPlatform } from '../../platform/runtime';
import { useBackClose } from '../../services/backNavigation';
import { useShareStore } from '../../store/useShareStore';
import { formatDate, formatSize, folderPath } from './format';

interface FileInfoSheetProps {
  item: OgItem;
  /** Why the file could not be previewed, when it could not. */
  message?: string;
  onClose: () => void;
}

/**
 * The honest fallback for formats OG has no viewer for: everything about the file,
 * a share sheet and "open with" — never a blank screen or a crash.
 */
export function FileInfoSheet({ item, message, onClose }: FileInfoSheetProps) {
  const [actionError, setActionError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  useBackClose(onClose, true);

  const folder = folderPath(item);
  const location = folder ? `${folder}/${item.title}` : item.sourcePath ?? 'Location unavailable';

  const openExternally = async () => {
    if (!item.sourcePath) {
      setActionError('This file has no readable location.');
      return;
    }
    setOpening(true);
    setActionError(null);
    try {
      await deviceScanner.openFile(item.sourcePath, item.mime || 'application/octet-stream');
      onClose();
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : 'No installed app can open this file format.');
    } finally {
      setOpening(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-[var(--scrim)]" role="presentation" onClick={onClose}>
      <section
        role="dialog"
        aria-modal="true"
        aria-label={`${item.title || 'File'} information`}
        onClick={(event) => event.stopPropagation()}
        className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-t-2xl border border-[var(--border)] bg-[var(--surface)] p-4 pb-[calc(1rem+var(--safe-area-bottom))] shadow-2xl sm:mb-6 sm:rounded-2xl"
      >
        <div className="mb-3 flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="break-words text-base font-semibold">{item.title || 'Untitled file'}</p>
            <p className="mt-0.5 text-xs text-[var(--muted)]">
              {item.mime || 'Unknown type'}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close file information"
            onClick={onClose}
            className="grid size-9 shrink-0 place-items-center rounded-lg text-[var(--muted)] hover:bg-[var(--hover)]"
          >
            <X aria-hidden size={16} />
          </button>
        </div>

        {(message || actionError) && (
          <p role="alert" className="mb-3 rounded-lg bg-[var(--warning-soft)] px-3 py-2 text-xs text-[var(--warning)]">
            {actionError ?? message}
          </p>
        )}

        <dl className="divide-y divide-[var(--border)] text-sm">
          <div className="flex gap-3 py-2">
            <dt className="w-24 shrink-0 text-[var(--muted)]">Name</dt>
            <dd className="min-w-0 flex-1 break-words">{item.title || 'Untitled file'}</dd>
          </div>
          <div className="flex gap-3 py-2">
            <dt className="w-24 shrink-0 text-[var(--muted)]">Path</dt>
            <dd className="min-w-0 flex-1 break-all text-xs">{location}</dd>
          </div>
          <div className="flex gap-3 py-2">
            <dt className="w-24 shrink-0 text-[var(--muted)]">Size</dt>
            <dd className="min-w-0 flex-1">{formatSize(item.size)}</dd>
          </div>
          <div className="flex gap-3 py-2">
            <dt className="w-24 shrink-0 text-[var(--muted)]">Modified</dt>
            <dd className="min-w-0 flex-1">{formatDate(item.modifiedAt)}</dd>
          </div>
        </dl>

        <div className="mt-4 grid gap-2">
          <button
            type="button"
            onClick={() => void openExternally()}
            disabled={opening || getPlatform().kind !== 'capacitor'}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--accent-files)] px-4 text-sm font-semibold text-white disabled:opacity-60"
          >
            <ExternalLink aria-hidden size={16} />
            {opening ? 'Opening…' : 'Open with another app'}
          </button>
          <button
            type="button"
            onClick={() => {
              useShareStore.getState().open(item);
              onClose();
            }}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[var(--border)] px-4 text-sm font-medium"
          >
            <FileUp aria-hidden size={16} /> Share file
          </button>
        </div>
      </section>
    </div>
  );
}
