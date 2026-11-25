import { clsx } from 'clsx';
import { Calendar, Inbox, ListChecks, StickyNote, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useBackClose } from '../../services/backNavigation';

export interface CaptureDestination {
  id: string;
  label: string;
  icon?: 'inbox' | 'daily' | 'note';
}

interface CaptureSheetProps {
  open: boolean;
  destinations: CaptureDestination[];
  onSave: (text: string, destinationId: string) => void;
  onClose: () => void;
}

function toChecklist(text: string): string {
  return text
    .split('\n')
    .map((line) => (line.trim() ? `- [ ] ${line.replace(/^\s*[-*+]\s+/, '')}` : line))
    .join('\n');
}

function fromChecklist(text: string): string {
  return text
    .split('\n')
    .map((line) => line.replace(/^\s*[-*+]\s+\[[ xX]\]\s+/, ''))
    .join('\n');
}

export function CaptureSheet({ open, destinations, onSave, onClose }: CaptureSheetProps) {
  const [text, setText] = useState('');
  const [destination, setDestination] = useState('inbox');
  const [checklist, setChecklist] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (open) {
      setText('');
      setDestination('inbox');
      setChecklist(false);
      requestAnimationFrame(() => textareaRef.current?.focus());
    }
  }, [open]);

  const close = useCallback(() => {
    if (text.trim()) onSave(text.trim(), destination);
    onClose();
  }, [text, destination, onSave, onClose]);
  useBackClose(close, open);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, close]);

  if (!open) return null;

  const toggleChecklist = () => {
    setText((value) => (checklist ? fromChecklist(value) : toChecklist(value)));
    setChecklist(!checklist);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <button
        type="button"
        aria-label="Close capture"
        onClick={close}
        className="og-scrim absolute inset-0 bg-black/55 backdrop-blur-[2px]"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Quick capture"
        className="og-sheet relative flex h-[85%] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-[var(--og-border)] bg-[var(--og-surface)] pb-[var(--safe-area-bottom)] shadow-[var(--og-shadow)] sm:h-[80%] sm:rounded-2xl"
      >
        <div className="flex flex-none items-center gap-2 border-b border-[var(--og-border)] px-4 py-3">
          <h2 className="flex-1 text-sm font-semibold text-[var(--og-text)]">Quick capture</h2>
          <button
            type="button"
            onClick={toggleChecklist}
            aria-pressed={checklist}
            className={clsx(
              'flex items-center gap-1.5 rounded-[var(--r-md)] border px-2.5 py-1.5 text-xs font-medium transition-colors',
              checklist
                ? 'border-[var(--og-accent)] bg-[var(--og-accent-soft)] text-[var(--og-accent-ink)]'
                : 'border-[var(--og-border)] text-[var(--og-muted)] hover:text-[var(--og-text)]',
            )}
          >
            <ListChecks size={14} /> Checklist
          </button>
          <button
            type="button"
            aria-label="Close"
            onClick={close}
            className="rounded-[var(--r-md)] p-2 text-[var(--og-muted)] hover:bg-[var(--og-hover)] hover:text-[var(--og-text)]"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex flex-none flex-wrap items-center gap-1.5 border-b border-[var(--og-border)] px-4 py-2">
          {destinations.map((item) => {
            const Icon = item.icon === 'daily' ? Calendar : item.icon === 'note' ? StickyNote : Inbox;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setDestination(item.id)}
                aria-pressed={destination === item.id}
                className={clsx(
                  'flex items-center gap-1.5 rounded-[var(--r-full)] border px-2.5 py-1 text-xs transition-colors',
                  destination === item.id
                    ? 'border-[var(--og-accent)] bg-[var(--og-accent-soft)] text-[var(--og-accent-ink)]'
                    : 'border-[var(--og-border)] text-[var(--og-muted)] hover:text-[var(--og-text)]',
                )}
              >
                <Icon size={12} />
                {item.label}
              </button>
            );
          })}
        </div>

        <textarea
          ref={textareaRef}
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="Capture a thought… #tags · - [ ] tasks"
          aria-label="Capture text"
          className="og-editor-textarea min-h-0 flex-1 px-4 py-3"
        />

        <div className="flex flex-none items-center gap-2 border-t border-[var(--og-border)] px-4 py-2 text-[11px] text-[var(--og-muted-2)]">
          <span>{text.length} chars</span>
          <span className="ml-auto">Leaving this sheet saves automatically</span>
        </div>
      </div>
    </div>
  );
}
