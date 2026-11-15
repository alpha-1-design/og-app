import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { clsx } from 'clsx';

type ArtVariant = 'music' | 'movies' | 'files' | 'notes' | 'search' | 'storage' | 'projects';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: { label: string; onClick: () => void; disabled?: boolean };
  secondary?: { label: string; onClick: () => void };
  footer?: ReactNode;
  /** Section accent, so each library surface keeps its identity. */
  tone?: { icon: string; soft: string };
  /** A small illustration built from the subject itself, not generic decoration. */
  art?: ArtVariant;
  /** Formats or capabilities that will appear here, shown as quiet chips. */
  hint?: string[];
  className?: string;
}

/** Layered tiles that preview what will appear here, at the same 12px radius as real cards. */
function Art({ variant, icon: Icon, tone }: { variant: ArtVariant; icon: LucideIcon; tone?: EmptyStateProps['tone'] }) {
  const soft = tone?.soft ?? 'var(--accent-soft)';
  const ink = tone?.icon ?? 'var(--accent-ink)';
  const tile = 'absolute grid place-items-center rounded-xl border border-[var(--border)] bg-[var(--surface)]';
  const front = { background: `linear-gradient(155deg, var(--surface) 30%, ${soft})`, boxShadow: '0 10px 24px -14px rgba(20, 24, 20, 0.45)' };

  if (variant === 'music' || variant === 'movies') {
    const portrait = variant === 'movies';
    return (
      <div aria-hidden="true" className="relative mb-5 h-28 w-36">
        <span className={clsx(tile, 'left-1 top-4 size-[68px] -rotate-12')} style={{ backgroundColor: soft, borderColor: 'transparent' }} />
        <span className={clsx(tile, 'right-1 top-2 size-[68px] rotate-6')} style={{ backgroundColor: soft, borderColor: 'transparent', opacity: 0.75 }} />
        <span
          className={clsx(
            tile,
            portrait ? 'left-1/2 top-0 h-28 w-[76px] -translate-x-1/2' : 'left-1/2 top-4 size-[88px] -translate-x-1/2',
          )}
          style={{ ...front, color: ink, borderColor: 'var(--border-2)' }}
        >
          <Icon size={portrait ? 30 : 32} strokeWidth={1.4} />
        </span>
      </div>
    );
  }

  if (variant === 'files' || variant === 'projects') {
    return (
      <div aria-hidden="true" className="relative mb-5 h-28 w-36">
        <span className={clsx(tile, 'left-1 top-7 h-16 w-24 -rotate-6')} style={{ backgroundColor: soft, borderColor: 'transparent' }} />
        <span className={clsx(tile, 'right-1 top-2 h-20 w-24 rotate-3')} style={{ ...front, color: ink, borderColor: 'var(--border-2)' }}>
          <Icon size={28} strokeWidth={1.4} />
        </span>
        <span className="absolute bottom-0 left-8 h-1.5 w-16 rounded-full bg-[var(--surface-3)]" />
      </div>
    );
  }

  if (variant === 'notes') {
    return (
      <div aria-hidden="true" className="relative mb-5 h-24 w-32">
        <span className={clsx(tile, 'left-2 top-4 h-16 w-20 -rotate-6')} style={{ backgroundColor: soft, opacity: 0.6 }} />
        <span className={clsx(tile, 'left-6 top-1 h-20 w-20 rotate-2')} style={{ color: ink }}>
          <Icon size={24} strokeWidth={1.5} />
        </span>
        <span className="absolute bottom-1 right-2 h-1.5 w-12 rounded-full bg-[var(--surface-3)]" />
      </div>
    );
  }

  if (variant === 'storage') {
    return (
      <div aria-hidden="true" className="relative mb-5 h-24 w-32">
        {[0, 1, 2].map((row) => (
          <span
            key={row}
            className="absolute left-1/2 h-5 -translate-x-1/2 rounded-lg border border-[var(--border)] bg-[var(--surface)]"
            style={{ width: `${88 - row * 12}px`, top: `${12 + row * 18}px`, backgroundColor: row === 1 ? soft : undefined }}
          />
        ))}
        <span className="absolute left-1/2 top-6 grid size-9 -translate-x-1/2 place-items-center rounded-lg" style={{ color: ink }}>
          <Icon size={18} strokeWidth={1.6} />
        </span>
      </div>
    );
  }

  return (
    <div aria-hidden="true" className="relative mb-5 h-24 w-32">
      <span className={clsx(tile, 'left-4 top-2 h-20 w-16 -rotate-3')} style={{ backgroundColor: soft, opacity: 0.6 }} />
      <span className={clsx(tile, 'left-8 top-4 h-16 w-14 rotate-2')}>
        <span className="w-6 space-y-1">
          <span className="block h-1 rounded-full bg-[var(--border-2)]" />
          <span className="block h-1 w-4 rounded-full bg-[var(--border-2)]" />
        </span>
      </span>
      <span
        className={clsx(tile, 'right-1 bottom-1 size-9')}
        style={{ color: ink, borderColor: ink }}
      >
        <Icon size={16} strokeWidth={2} />
      </span>
    </div>
  );
}

/**
 * One shape for every "nothing here yet" moment: a subject illustration, a short
 * title, one sentence of context and at most one primary action.
 */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  secondary,
  footer,
  tone,
  art,
  hint,
  className,
}: EmptyStateProps) {
  return (
    <div className={clsx('flex flex-col items-center justify-center px-6 py-12 text-center', className)}>
      {art ? <Art variant={art} icon={Icon} tone={tone} /> : null}
      {!art && (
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
      )}
      <h2 className="text-base font-semibold tracking-[-0.01em]">{title}</h2>
      {description && (
        <p className="mt-1.5 max-w-[20rem] text-sm leading-relaxed text-[var(--muted)]">{description}</p>
      )}
      {hint && hint.length > 0 && (
        <ul className="mt-4 flex flex-wrap items-center justify-center gap-1.5">
          {hint.map((item) => (
            <li
              key={item}
              className="rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1 font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--muted)]"
            >
              {item}
            </li>
          ))}
        </ul>
      )}
      {action && (
        <button
          type="button"
          onClick={action.onClick}
          disabled={action.disabled}
          className="mt-5 min-h-11 rounded-xl bg-[var(--accent-ink)] px-5 text-sm font-semibold text-[var(--bg)] transition-transform active:scale-[0.98] disabled:opacity-60"
        >
          {action.label}
        </button>
      )}
      {secondary && (
        <button
          type="button"
          onClick={secondary.onClick}
          className="mt-2 min-h-11 rounded-lg px-3 text-sm font-medium text-[var(--accent-ink)] hover:bg-[var(--hover)]"
        >
          {secondary.label}
        </button>
      )}
      {footer && <div className="mt-3 text-xs text-[var(--muted)]">{footer}</div>}
    </div>
  );
}
