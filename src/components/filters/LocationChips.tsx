import { clsx } from 'clsx';
import type { StorageVolumeInfo } from '../../types/StorageVolume';

interface LocationChipsProps {
  volumes: StorageVolumeInfo[];
  activeId: string;
  onChange: (id: string) => void;
  accentClass?: string;
}

const DEFAULT_ACTIVE = 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text)]';
const DEFAULT_IDLE = 'border-[var(--border)] text-[var(--muted)] hover:bg-[var(--hover)]';

/** One shared location facet, embedded inside each module's single chip rail. */
export function LocationChips({ volumes, activeId, onChange, accentClass = DEFAULT_ACTIVE }: LocationChipsProps) {
  const visible = volumes.filter((volume) => volume.state !== 'unmounted' || volume.id === activeId);
  return (
    <div role="group" aria-label="Storage locations" className="flex shrink-0 items-center gap-2">
      <button
        type="button"
        aria-pressed={activeId === 'all'}
        onClick={() => onChange('all')}
        className={clsx('min-h-11 shrink-0 rounded-full border px-3 text-sm', activeId === 'all' ? accentClass : DEFAULT_IDLE)}
      >
        All locations
      </button>
      {visible.map((volume) => (
        <button
          key={volume.id}
          type="button"
          aria-pressed={activeId === volume.id}
          onClick={() => onChange(volume.id)}
          className={clsx('min-h-11 shrink-0 rounded-full border px-3 text-sm', activeId === volume.id ? accentClass : DEFAULT_IDLE)}
        >
          {volume.label}
        </button>
      ))}
      <span aria-hidden="true" className="mx-1 h-6 w-px shrink-0 bg-[var(--border)]" />
    </div>
  );
}
