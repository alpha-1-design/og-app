import { clsx } from 'clsx';
import type { ReactNode } from 'react';

interface IconButtonProps {
  label: string;
  icon: ReactNode;
  onClick?: () => void;
  active?: boolean;
  toggle?: boolean;
  disabled?: boolean;
  danger?: boolean;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  type?: 'button' | 'submit';
}

export function IconButton({
  label,
  icon,
  onClick,
  active = false,
  toggle = false,
  disabled = false,
  danger = false,
  size = 'md',
  className,
  type = 'button',
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      aria-pressed={toggle ? active : undefined}
      onClick={onClick}
      disabled={disabled}
      className={clsx(
        'inline-flex flex-none items-center justify-center rounded-[var(--r-md)] transition-colors duration-150',
        size === 'sm' ? 'h-8 w-8' : size === 'lg' ? 'h-11 w-11' : 'h-9 w-9',
        danger
          ? 'text-[var(--og-muted)] hover:bg-[var(--og-danger-soft)] hover:text-[var(--og-danger)]'
          : 'text-[var(--og-muted)] hover:bg-[var(--og-hover)] hover:text-[var(--og-text)]',
        active && 'bg-[var(--og-accent-soft)] text-[var(--og-accent)] hover:text-[var(--og-accent)]',
        disabled && 'opacity-40 pointer-events-none',
        className,
      )}
    >
      {icon}
    </button>
  );
}
