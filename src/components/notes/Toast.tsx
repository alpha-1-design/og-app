import { clsx } from 'clsx';
import type { ToastMessage } from '../../modules/notes/notes.types';

export function Toast({ toast, onDismiss }: { toast: ToastMessage | null; onDismiss: () => void }) {
  if (!toast) return null;
  return (
    <div
      key={toast.id}
      role="status"
      aria-live="polite"
      className="og-toast pointer-events-auto flex items-center gap-3 rounded-[var(--r-lg)] border border-[var(--og-border)] bg-[var(--og-surface)] px-3.5 py-2.5 text-sm text-[var(--og-text)] shadow-[var(--og-shadow)]"
    >
      <span className="min-w-0 flex-1 truncate">{toast.text}</span>
      {toast.actionLabel && (
        <button
          type="button"
          onClick={() => {
            toast.onAction?.();
            onDismiss();
          }}
          className="flex-none font-medium text-[var(--og-accent-ink)] hover:text-[var(--og-accent)]"
        >
          {toast.actionLabel}
        </button>
      )}
      <button
        type="button"
        aria-label="Dismiss"
        onClick={onDismiss}
        className={clsx('flex-none text-[var(--og-muted)] hover:text-[var(--og-text)]')}
      >
        ×
      </button>
    </div>
  );
}
