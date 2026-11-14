import { clsx } from 'clsx';
import type { ReactNode } from 'react';

interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  body?: string;
  children?: ReactNode;
  compact?: boolean;
}

export function EmptyState({ icon, title, body, children, compact = false }: EmptyStateProps) {
  return (
    <div
      className={clsx(
        'flex h-full flex-col items-center justify-center gap-3 px-6 text-center',
        compact ? 'py-10' : 'py-16',
      )}
    >
      <div
        className={clsx(
          'art-3 flex items-center justify-center rounded-full text-white/90',
          compact ? 'h-12 w-12' : 'h-16 w-16',
        )}
      >
        {icon}
      </div>
      <h2 className={clsx('font-semibold text-[var(--og-text)]', compact ? 'text-sm' : 'text-base')}>
        {title}
      </h2>
      {body && <p className="max-w-xs text-sm leading-relaxed text-[var(--og-muted)]">{body}</p>}
      {children && <div className="mt-2 flex flex-wrap items-center justify-center gap-2">{children}</div>}
    </div>
  );
}
