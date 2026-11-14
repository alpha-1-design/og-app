import { clsx } from 'clsx';
import { useMemo } from 'react';
import type { SlashItem } from '../../modules/notes/constants';
import { filterSlashItems } from '../../modules/notes/constants';

interface SlashMenuProps {
  query: string;
  items: SlashItem[];
  index: number;
  onSelect: (id: string) => void;
  onHover: (index: number) => void;
  onClose: () => void;
}

export function SlashMenu({ query, items, index, onSelect, onHover, onClose }: SlashMenuProps) {
  const filtered = useMemo(() => filterSlashItems(items, query), [items, query]);

  if (filtered.length === 0) {
    return (
      <div className="og-pop rounded-[var(--r-lg)] border border-[var(--og-border)] bg-[var(--og-surface)] p-3 text-sm text-[var(--og-muted)] shadow-[var(--og-shadow)]">
        No block matches “{query}”
      </div>
    );
  }

  return (
    <div
      role="listbox"
      aria-label="Insert block"
      className="og-pop overflow-hidden rounded-[var(--r-lg)] border border-[var(--og-border)] bg-[var(--og-surface)] shadow-[var(--og-shadow)]"
    >
      <div className="max-h-64 overflow-y-auto p-1.5">
        {filtered.map((item, i) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              role="option"
              aria-selected={i === index}
              onMouseMove={() => onHover(i)}
              onClick={() => onSelect(item.id)}
              className={clsx(
                'flex w-full items-center gap-3 rounded-[var(--r-md)] px-2.5 py-2 text-left',
                i === index ? 'bg-[var(--og-accent-soft)]' : 'hover:bg-[var(--og-hover)]',
              )}
            >
              <span
                className={clsx(
                  'flex h-8 w-8 flex-none items-center justify-center rounded-[var(--r-sm)] border border-[var(--og-border)]',
                  i === index ? 'text-[var(--og-accent)]' : 'text-[var(--og-muted)]',
                )}
              >
                <Icon size={16} />
              </span>
              <span className="min-w-0">
                <span className={clsx('block text-sm', i === index ? 'text-[var(--og-text)]' : 'text-[var(--og-text-2)]')}>
                  {item.label}
                </span>
                <span className="block truncate text-xs text-[var(--og-muted)]">{item.hint}</span>
              </span>
            </button>
          );
        })}
      </div>
      <div className="flex items-center justify-between border-t border-[var(--og-border)] px-3 py-1.5 text-[10px] text-[var(--og-muted-2)]">
        <span>↑↓ select · Enter insert · Esc close</span>
        <button type="button" onClick={onClose} className="hover:text-[var(--og-muted)]">
          close
        </button>
      </div>
    </div>
  );
}
