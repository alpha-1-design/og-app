import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { SHORTCUT_GROUPS } from '../../modules/notes/constants';

interface ShortcutCheatSheetProps {
  open: boolean;
  onClose: () => void;
}

export function ShortcutCheatSheet({ open, onClose }: ShortcutCheatSheetProps) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (open) closeRef.current?.focus();
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        aria-label="Close shortcuts"
        onClick={onClose}
        className="og-scrim absolute inset-0 bg-black/55 backdrop-blur-[2px]"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Keyboard shortcuts"
        className="og-pop relative max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[var(--og-border)] bg-[var(--og-surface)] p-5 shadow-[var(--og-shadow)]"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-semibold text-[var(--og-text)]">Keyboard shortcuts</h2>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-[var(--r-md)] p-1.5 text-[var(--og-muted)] hover:bg-[var(--og-hover)] hover:text-[var(--og-text)]"
          >
            <X size={16} />
          </button>
        </div>
        <div className="flex flex-col gap-4">
          {SHORTCUT_GROUPS.map((group) => (
            <section key={group.label}>
              <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--og-muted-2)]">
                {group.label}
              </h3>
              <ul className="flex flex-col divide-y divide-[var(--og-border)]">
                {group.items.map((item) => (
                  <li key={item.action} className="flex items-center justify-between gap-3 py-1.5">
                    <span className="text-sm text-[var(--og-text-2)]">{item.action}</span>
                    <span className="flex flex-none items-center gap-1">
                      {item.keys.map((key) => (
                        <kbd
                          key={key}
                          className="rounded border border-[var(--og-border)] bg-[var(--og-surface-2)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--og-muted)]"
                        >
                          {key}
                        </kbd>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
