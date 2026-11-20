import { useEffect, useRef, useState } from 'react';
import { Pencil } from 'lucide-react';
import { useBackClose } from '../../services/backNavigation';

interface RenameDialogProps {
  title: string;
  initialValue: string;
  /** Extra line so the user knows what is (and is not) being renamed. */
  hint?: string;
  onCancel: () => void;
  onSave: (name: string) => Promise<void> | void;
}

/** Renames an item inside OG. Device files keep their original name on disk. */
export function RenameDialog({ title, initialValue, hint, onCancel, onSave }: RenameDialogProps) {
  const [value, setValue] = useState(initialValue);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const clean = value.trim();
  // Back must dismiss the dialog itself, not navigate beneath it.
  useBackClose(() => { if (!busy) onCancel(); }, true);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  return (
    <div className="fixed inset-0 z-[70] bg-[var(--scrim)]" role="presentation" onClick={onCancel}>
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="rename-title"
        onClick={(event) => event.stopPropagation()}
        className="absolute inset-x-4 bottom-4 mx-auto max-w-lg rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 pb-[calc(var(--safe-area-bottom)+20px)] shadow-xl"
      >
        <h2 id="rename-title" className="flex items-center gap-2 text-lg font-semibold">
          <Pencil aria-hidden size={16} className="text-[var(--accent-ink)]" /> {title}
        </h2>
        <form
          className="mt-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!clean || clean === initialValue || busy) return;
            setBusy(true);
            setError(null);
            void Promise.resolve(onSave(clean))
              .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'The new name could not be saved.'))
              .finally(() => setBusy(false));
          }}
        >
          <label htmlFor="rename-input" className="sr-only">New name</label>
          <input
            ref={inputRef}
            id="rename-input"
            value={value}
            maxLength={120}
            onChange={(event) => setValue(event.target.value)}
            className="min-h-12 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring-color)]"
          />
          {hint && <p className="mt-2 text-xs text-[var(--muted)]">{hint}</p>}
          {error && <p role="alert" className="mt-2 text-sm text-[var(--danger)]">{error}</p>}
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" onClick={onCancel} className="min-h-11 rounded-lg border border-[var(--border)] px-4 text-sm">
              Cancel
            </button>
            <button
              type="submit"
              disabled={!clean || clean === initialValue || busy}
              className="min-h-11 rounded-lg bg-[var(--accent-ink)] px-4 text-sm font-semibold text-[var(--bg)] disabled:opacity-50"
            >
              {busy ? 'Saving…' : 'Save name'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
