import { clsx } from 'clsx';
import { X } from 'lucide-react';

interface TagChipProps {
  tag: string;
  count?: number;
  active?: boolean;
  onClick?: () => void;
  onRemove?: () => void;
  title?: string;
}

export function TagChip({ tag, count, active = false, onClick, onRemove, title }: TagChipProps) {
  return (
    <span
      className={clsx(
        'inline-flex flex-none items-center gap-1 rounded-[var(--r-full)] border px-2 py-1 font-mono text-[11px] leading-5 transition-colors',
        active
          ? 'border-[var(--og-accent)] bg-[var(--og-accent-soft)] text-[var(--og-accent-ink)]'
          : 'border-[var(--og-border)] bg-[var(--og-surface-2)] text-[var(--og-muted)]',
        onClick && 'cursor-pointer hover:border-[var(--og-accent)] hover:text-[var(--og-accent-ink)]',
      )}
    >
      <button type="button" onClick={onClick} title={title ?? `#${tag}`} className="min-h-9 px-1 outline-none">
        #{tag}
        {typeof count === 'number' && <span className="ml-1 tabular-nums opacity-70">{count}</span>}
      </button>
      {onRemove && (
        <button
          type="button"
          aria-label={`Remove tag ${tag}`}
          onClick={onRemove}
          className="-mr-0.5 grid min-h-9 min-w-9 place-items-center rounded-full hover:text-[var(--og-danger)]"
        >
          <X size={11} />
        </button>
      )}
    </span>
  );
}
