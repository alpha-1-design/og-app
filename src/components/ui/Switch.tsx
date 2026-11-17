import { Check } from 'lucide-react';
import { clsx } from 'clsx';

interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
}

/**
 * 52 × 32 track with a 26px knob inset 2px, so the knob travels 22px and always
 * ends 2px inside the track — it can never look like it slides out. Off shows a
 * hollow dot on a bordered neutral track; on shows a check on a filled track.
 */
export function Switch({ checked, onChange, label, disabled = false }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={clsx(
        'relative h-8 w-[52px] flex-none rounded-full border transition-colors duration-200 before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-[""] disabled:opacity-45',
        checked
          ? 'border-[var(--accent-ink)] bg-[var(--accent-ink)]'
          : 'border-[var(--border-2)] bg-[var(--surface-2)]',
      )}
    >
      <span
        className={clsx(
          'absolute left-0.5 top-0.5 grid size-[26px] place-items-center rounded-full bg-white shadow-sm transition-transform duration-[240ms] [transition-timing-function:cubic-bezier(0.34,1.56,0.64,1)]',
          checked ? 'translate-x-[22px] text-[var(--accent-ink)]' : 'translate-x-0 text-[var(--muted-2)]',
        )}
      >
        {checked ? (
          <Check aria-hidden="true" size={13} strokeWidth={3.5} />
        ) : (
          <span aria-hidden="true" className="size-2 rounded-full border border-[var(--border-2)]" />
        )}
      </span>
    </button>
  );
}
