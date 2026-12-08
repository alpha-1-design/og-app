import { useEffect } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { clsx } from 'clsx';
import { Sheet } from '../ui/Sheet';
import { useEqualizerStore } from '../../store/useEqualizerStore';
import {
  bandLabel,
  EQ_FREQUENCIES,
  EQ_GAIN_LIMIT,
  EQ_PRESETS,
  type EqualizerSettings,
} from '../../services/equalizer';

function gainText(gain: number): string {
  return gain > 0 ? `+${gain}` : String(gain);
}

/**
 * Five bands, device presets and an on/off switch. The curve is saved as soon
 * as it changes, so it survives a restart and applies to the next track too.
 */
export function EqualizerSheet({ onClose }: { onClose: () => void }) {
  const settings = useEqualizerStore((state) => state.settings);
  const saving = useEqualizerStore((state) => state.saving);
  const error = useEqualizerStore((state) => state.error);
  const load = useEqualizerStore((state) => state.load);
  const setEnabled = useEqualizerStore((state) => state.setEnabled);
  const setPreset = useEqualizerStore((state) => state.setPreset);
  const setBand = useEqualizerStore((state) => state.setBand);

  useEffect(() => {
    void load();
  }, [load]);

  const active = settings.enabled;
  const currentPreset = EQ_PRESETS.find((preset) => preset.id === settings.preset);

  return (
    <Sheet labelledBy="equalizer-title" size="compact" onClose={onClose}>
      <div className="px-4 pb-4 pt-2">
        <div className="flex items-start justify-between gap-3 px-1">
          <div className="min-w-0">
            <h2 id="equalizer-title" className="flex items-center gap-2 text-lg font-semibold">
              <SlidersHorizontal size={18} aria-hidden="true" className="text-[var(--accent-music)]" />
              Equalizer
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">
              {currentPreset ? `${currentPreset.label} curve` : 'Your own curve'} · {active ? 'on' : 'off'}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={active}
            aria-label="Equalizer"
            onClick={() => void setEnabled(!active).catch(() => undefined)}
            className={clsx(
              'relative mt-1 h-8 w-14 shrink-0 rounded-full border transition-colors',
              active ? 'border-[var(--accent-music)] bg-[var(--accent-music)]' : 'border-[var(--border-2)] bg-[var(--surface-3)]',
            )}
          >
            <span
              aria-hidden="true"
              className={clsx(
                'absolute top-0.5 size-6 rounded-full bg-white shadow transition-[left]',
                active ? 'left-[calc(100%-1.625rem)]' : 'left-0.5',
              )}
            />
          </button>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {EQ_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              aria-pressed={settings.preset === preset.id}
              onClick={() => void setPreset(preset.id).catch(() => undefined)}
              className={clsx(
                'min-h-11 rounded-full border px-3.5 text-sm transition-colors',
                settings.preset === preset.id
                  ? 'border-[var(--accent-music)] bg-[var(--accent-music-soft)] font-semibold text-[var(--text)]'
                  : 'border-[var(--border)] text-[var(--muted)] hover:bg-[var(--hover)]',
              )}
            >
              {preset.label}
            </button>
          ))}
        </div>

        <ul className="mt-5 space-y-3">
          {EQ_FREQUENCIES.map((frequency, index) => (
            <li key={frequency}>
              <div className="mb-1 flex items-baseline justify-between text-xs">
                <span className="font-medium">{bandLabel(frequency)} Hz</span>
                <span className="font-mono tabular-nums text-[var(--muted)]">{gainText(settings.gains[index] ?? 0)} dB</span>
              </div>
              <input
                type="range"
                min={-EQ_GAIN_LIMIT}
                max={EQ_GAIN_LIMIT}
                step={1}
                value={settings.gains[index] ?? 0}
                disabled={!active}
                aria-label={`${bandLabel(frequency)} hertz gain`}
                onChange={(event) => void setBand(index, Number(event.target.value)).catch(() => undefined)}
                className="h-11 w-full accent-[var(--accent-music)] disabled:opacity-45"
              />
            </li>
          ))}
        </ul>

        {!active && (
          <p className="mt-2 text-xs leading-relaxed text-[var(--muted)]">
            Turn the equalizer on to hear the curve. Music keeps playing unchanged until then.
          </p>
        )}
        {saving && <p className="mt-2 text-xs text-[var(--muted)]">Saving…</p>}
        {error && <p role="alert" className="mt-2 text-xs text-[var(--danger)]">{error}</p>}
        <p className="mt-3 text-[11px] leading-relaxed text-[var(--muted-2)]">
          Works with headphones, Bluetooth and the phone speaker. Android applies the curve to the current audio session.
        </p>
      </div>
    </Sheet>
  );
}

/** Re-exported for screens that show the saved curve without the sheet. */
export type { EqualizerSettings };
