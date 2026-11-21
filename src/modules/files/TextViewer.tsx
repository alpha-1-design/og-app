import { useEffect, useState } from 'react';
import { LoaderCircle, X } from 'lucide-react';
import type { OgItem } from '../../types/OgItem';
import { getPlatform } from '../../platform/runtime';
import { useBackClose } from '../../services/backNavigation';
import { formatSize } from './format';

/** Reading more than this in one screen is pointless; the rest is truncated. */
const MAX_TEXT_BYTES = 4 * 1024 * 1024;

type Status = 'loading' | 'ready' | 'error';

/**
 * Text files used to have no viewer at all: tapping one only opened the details
 * panel. This renders the file itself, decoded as UTF-8, from any content:// URI.
 */
export function TextViewer({ item, onClose }: { item: OgItem; onClose: () => void }) {
  const [status, setStatus] = useState<Status>('loading');
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  useBackClose(onClose, true);

  useEffect(() => {
    let cancelled = false;
    if (!item.sourcePath) {
      setStatus('error');
      setError('This file has no readable location.');
      return;
    }
    setStatus('loading');
    setError('');
    getPlatform()
      .filesystem.readUriBytes(item.sourcePath)
      .then((bytes) => {
        if (cancelled) return;
        // A NUL byte in the first screenful means binary content, not text.
        const probe = bytes.subarray(0, 4096);
        if (probe.includes(0)) throw new Error('This file is not plain text.');
        const truncated = bytes.length > MAX_TEXT_BYTES;
        const decoded = new TextDecoder('utf-8').decode(bytes.subarray(0, MAX_TEXT_BYTES));
        setText(truncated ? `${decoded}\n\n… truncated at 4 MB` : decoded);
        setStatus('ready');
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        setError(cause instanceof Error ? cause.message : 'This file could not be read.');
        setStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [item.id, item.sourcePath]);

  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-[var(--bg)] pt-[var(--safe-area-top)] pl-[var(--safe-area-left)] pr-[var(--safe-area-right)]">
      <header className="flex flex-none items-center gap-3 border-b border-[var(--border)] bg-[var(--surface)] px-3 py-2">
        <button
          type="button"
          aria-label="Close text viewer"
          onClick={onClose}
          className="grid size-11 shrink-0 place-items-center rounded-lg text-[var(--muted)] hover:bg-[var(--hover)]"
        >
          <X aria-hidden size={18} />
        </button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{item.title || 'Text file'}</p>
          <p className="text-xs text-[var(--muted)]">{formatSize(item.size)}</p>
        </div>
      </header>
      <div className="min-h-0 flex-1 overflow-auto px-4 pb-[var(--safe-area-bottom)]">
        {status === 'loading' ? (
          <div role="status" className="flex min-h-48 items-center justify-center gap-2 text-sm text-[var(--muted)]">
            <LoaderCircle aria-hidden size={18} className="animate-spin" /> Reading file…
          </div>
        ) : status === 'error' ? (
          <p role="alert" className="mx-auto mt-8 max-w-md text-center text-sm text-[var(--danger)]">
            {error}
          </p>
        ) : (
          <pre className="whitespace-pre-wrap break-words py-4 font-mono text-[13px] leading-relaxed text-[var(--text)]">
            {text}
          </pre>
        )}
      </div>
    </div>
  );
}
