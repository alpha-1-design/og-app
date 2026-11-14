import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { clsx } from 'clsx';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: { label: string; onClick: () => void; disabled?: boolean };
  footer?: ReactNode;
  /** Section accent, so each library surface keeps its identity. */
  tone?: { icon: string; soft: string };
  className?: string;
}

/**
 * One shape for every "nothing here yet" moment: a soft icon, a short title,
 * one sentence of context and at most one primary action.
 */
export function EmptyState({ icon: Icon, title, description, action, footer, tone, className }: EmptyStateProps) {
  return (
    <div className={clsx('flex flex-col items-center justify-center px-6 py-12 text-center', className)}>
      <span
        aria-hidden="true"
        className="mb-4 grid size-14 place-items-center rounded-2xl"
        style={{
          backgroundColor: tone?.soft ?? 'var(--accent-soft)',
          color: tone?.icon ?? 'var(--accent-ink)',
        }}
      >
        <Icon size={26} strokeWidth={1.6} />
      </span>
      <h2 className="text-base font-semibold tracking-[-0.01em]">{title}</h2>
      {description && (
        <p className="mt-1.5 max-w-[19rem] text-sm leading-relaxed text-[var(--muted)]">{description}</p>
      )}
      {action && (
        <button
          type="button"
          onClick={action.onClick}
          disabled={action.disabled}
          className="mt-5 min-h-11 rounded-xl bg-[var(--accent-ink)] px-5 text-sm font-semibold text-[var(--bg)] disabled:opacity-60"
        >
          {action.label}
        </button>
      )}
      {footer && <div className="mt-3 text-xs text-[var(--muted)]">{footer}</div>}
    </div>
  );
}
