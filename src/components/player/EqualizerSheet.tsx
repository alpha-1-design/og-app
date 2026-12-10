import { useEffect, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  AudioLines,
  Check,
  Clapperboard,
  Guitar,
  Headphones,
  Mic2,
  Music2,
  Radio,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  Waves,
  X,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { clsx } from 'clsx';
import { Sheet } from '../ui/Sheet';
import { useEqualizerStore } from '../../store/useEqualizerStore';
import { readSpectrum, SPECTRUM_BINS } from '../../services/spectrum';
import {
  EQ_FREQUENCIES,
  EQ_GAIN_LIMIT,
  EQ_OUTPUT_LABELS,
  EQ_OUTPUT_PROFILES,
  EQ_PRESETS,
  EQ_REVERB_LABELS,
  EQ_REVERB_PRESETS,
  bandLabel,
  clippingRisk,
  headroomDb as calculateHeadroomDb,
  type EqualizerSettings,
  type OutputProfile,
  type ReverbPreset,
} from '../../services/equalizer';

const BAND_WIDTH = 320;
const BAND_HEIGHT = 120;
const BAND_TOP = 12;
const BAND_BOTTOM = 108;
const BAND_PAD = 8;
const BAND_STEP = (BAND_WIDTH - BAND_PAD * 2) / EQ_FREQUENCIES.length;

const PRESET_ICONS: Record<string, LucideIcon> = {
  flat: AudioLines,
  hiphop: Music2,
  rock: Guitar,
  electronic: Radio,
  metal: Zap,
  rnb: Mic2,
  folk: Guitar,
  bass: Volume2,
  vocal: Mic2,
  treble: AudioLines,
  warm: Waves,
  jazz: Music2,
  classical: Sparkles,
  cinema: Clapperboard,
  acoustic: Guitar,
};

function gainText(gain: number): string {
  return gain > 0 ? `+${gain}` : String(gain);
}

function gainToY(gain: number): number {
  const safe = Math.max(-EQ_GAIN_LIMIT, Math.min(EQ_GAIN_LIMIT, gain));
  return BAND_BOTTOM - ((safe + EQ_GAIN_LIMIT) / (EQ_GAIN_LIMIT * 2)) * (BAND_BOTTOM - BAND_TOP);
}

function yToGain(y: number): number {
  const raw = ((BAND_BOTTOM - y) / (BAND_BOTTOM - BAND_TOP)) * EQ_GAIN_LIMIT * 2 - EQ_GAIN_LIMIT;
  return Math.max(-EQ_GAIN_LIMIT, Math.min(EQ_GAIN_LIMIT, Math.round(raw)));
}

function VerticalBands({
  gains,
  spectrum,
  onCommit,
}: {
  gains: number[];
  spectrum: number[];
  onCommit: (gains: number[]) => void;
}) {
  const [draft, setDraft] = useState(gains);
  const [active, setActive] = useState<number | null>(null);

  useEffect(() => {
    if (active === null) setDraft(gains);
  }, [active, gains]);

  const pointFrom = (event: ReactPointerEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * BAND_WIDTH;
    const y = ((event.clientY - rect.top) / rect.height) * BAND_HEIGHT;
    const index = Math.max(0, Math.min(
      EQ_FREQUENCIES.length - 1,
      Math.floor((x - BAND_PAD) / BAND_STEP),
    ));
    return { index, gain: yToGain(y) };
  };

  const updateDraft = (event: ReactPointerEvent<SVGSVGElement>) => {
    const { index, gain } = pointFrom(event);
    setDraft((current) => current.map((value, band) => band === index ? gain : value));
    return index;
  };

  const finish = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (active === null) return;
    const { index, gain } = pointFrom(event);
    const next = [...draft];
    next[index] = gain;
    setDraft(next);
    onCommit(next);
    setActive(null);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const barStep = BAND_STEP / spectrum.length;

  return (
    <section aria-label="Ten band equalizer" className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3">
      <div className="grid grid-cols-10 text-center font-mono text-[10px] tabular-nums text-[var(--text-2)]">
        {draft.map((gain, index) => <span key={`value-${index}`}>{gainText(gain)}</span>)}
      </div>
      <svg
        viewBox={`0 0 ${BAND_WIDTH} ${BAND_HEIGHT}`}
        className="mt-1 h-32 w-full touch-none"
        aria-label="Ten band frequency response"
        onPointerDown={(event) => {
          const index = updateDraft(event);
          setActive(index);
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          if (active !== null) updateDraft(event);
        }}
        onPointerUp={finish}
        onPointerCancel={finish}
      >
        {spectrum.map((level, index) => {
          const height = Math.max(2, Math.min(1, level) * (BAND_BOTTOM - BAND_TOP));
          return (
            <rect
              key={`spectrum-${index}`}
              x={BAND_PAD + index * barStep}
              y={BAND_BOTTOM - height}
              width={Math.max(1, barStep)}
              height={height}
              rx={1}
              fill="var(--accent-music)"
              opacity={0.16}
              pointerEvents="none"
            />
          );
        })}
        {draft.map((gain, index) => {
          const x = BAND_PAD + index * BAND_STEP + BAND_STEP / 2;
          const y = gainToY(gain);
          return (
            <g key={EQ_FREQUENCIES[index]}>
              <line x1={x} x2={x} y1={BAND_TOP} y2={BAND_BOTTOM} stroke="var(--border-2)" />
              <circle cx={x} cy={gainToY(0)} r={2.5} fill="var(--muted-2)" />
              <rect
                x={x - 4}
                y={y - 9}
                width={8}
                height={18}
                rx={4}
                fill="var(--accent-ink)"
                stroke="var(--surface)"
                strokeWidth={1}
              />
            </g>
          );
        })}
      </svg>
      <div className="og-section-label mt-1 grid grid-cols-10 text-center text-[11px] text-[var(--muted)]">
        {EQ_FREQUENCIES.map((frequency) => <span key={frequency}>{bandLabel(frequency)}</span>)}
      </div>
      <div className="sr-only">
        {draft.map((gain, index) => (
          <input
            key={`input-${index}`}
            type="range"
            min={-EQ_GAIN_LIMIT}
            max={EQ_GAIN_LIMIT}
            value={gain}
            aria-label={`${bandLabel(EQ_FREQUENCIES[index])} hertz gain`}
            onChange={(event) => {
              const next = [...draft];
              next[index] = Number(event.target.value);
              setDraft(next);
              onCommit(next);
            }}
          />
        ))}
      </div>
    </section>
  );
}

function EffectSlider({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  return (
    <li>
      <div className="mb-1 flex items-baseline justify-between text-xs">
        <span className="font-medium">{label}</span>
        <span className="font-mono tabular-nums text-[var(--muted)]">{value}%</span>
      </div>
      <input
        type="range"
        min={0}
        max={100}
        step={1}
        value={value}
        aria-label={`${label} strength`}
        onChange={(event) => onChange(Number(event.target.value))}
        className="h-9 w-full accent-[var(--accent-music)]"
      />
    </li>
  );
}

function PresetCard({
  label,
  icon: Icon,
  selected,
  tone,
  onClick,
  onDelete,
}: {
  label: string;
  icon: LucideIcon;
  selected?: boolean;
  tone?: boolean;
  onClick: () => void;
  onDelete?: () => void;
}) {
  return (
    <div className={clsx(
      'flex min-h-[92px] items-center gap-2 rounded-2xl border p-3',
      selected || tone
        ? 'border-[var(--accent-music)] bg-[var(--accent-music-soft)]'
        : 'border-[var(--border)] bg-[var(--surface)]',
    )}
    >
      <button type="button" onClick={onClick} className="flex min-w-0 flex-1 items-center gap-3 text-left">
        <Icon size={18} aria-hidden="true" className="shrink-0 text-[var(--muted)]" />
        <span className="og-section-label min-w-0 flex-1 text-sm">{label}</span>
        {selected && <Check size={15} aria-hidden="true" className="shrink-0 text-[var(--accent-ink)]" />}
      </button>
      {onDelete && (
        <button
          type="button"
          aria-label={`Delete ${label}`}
          onClick={onDelete}
          className="grid size-8 shrink-0 place-items-center rounded-full text-[var(--muted-2)] hover:text-[var(--danger)]"
        >
          <X size={14} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

/** Lark-style equalizer: ten vertical bands and a grid of large preset cards. */
export function EqualizerSheet({ onClose }: { onClose: () => void }) {
  const settings = useEqualizerStore((state) => state.settings);
  const saving = useEqualizerStore((state) => state.saving);
  const error = useEqualizerStore((state) => state.error);
  const load = useEqualizerStore((state) => state.load);
  const setEnabled = useEqualizerStore((state) => state.setEnabled);
  const setPreset = useEqualizerStore((state) => state.setPreset);
  const setBands = useEqualizerStore((state) => state.setBands);
  const setEffect = useEqualizerStore((state) => state.setEffect);
  const setReverb = useEqualizerStore((state) => state.setReverb);
  const setOutput = useEqualizerStore((state) => state.setOutput);
  const setAutoHeadroom = useEqualizerStore((state) => state.setAutoHeadroom);
  const setBypass = useEqualizerStore((state) => state.setBypass);
  const saveCustomPreset = useEqualizerStore((state) => state.saveCustomPreset);
  const loadCustomPreset = useEqualizerStore((state) => state.loadCustomPreset);
  const deleteCustomPreset = useEqualizerStore((state) => state.deleteCustomPreset);
  const rememberOutput = useEqualizerStore((state) => state.rememberOutput);
  const forgetOutput = useEqualizerStore((state) => state.forgetOutput);
  const markCustom = useEqualizerStore((state) => state.markCustom);
  const [naming, setNaming] = useState(false);
  const [presetName, setPresetName] = useState('');
  const [panel, setPanel] = useState<'effects' | 'output' | null>(null);
  const [spectrum, setSpectrum] = useState<number[]>(() => Array.from({ length: SPECTRUM_BINS }, () => 0));

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    let disposed = false;
    const sample = () => {
      void readSpectrum().then((levels) => {
        if (!disposed) setSpectrum(levels);
      }).catch(() => undefined);
    };
    sample();
    const timer = window.setInterval(sample, 90);
    return () => {
      disposed = true;
      window.clearInterval(timer);
    };
  }, []);

  const active = settings.enabled;
  const allPresets = [...EQ_PRESETS, ...settings.customPresets];
  const currentPreset = allPresets.find((preset) => preset.id === settings.preset);
  const remembered = settings.outputPresets?.[settings.output];
  const risk = clippingRisk(settings);
  const trimDb = calculateHeadroomDb(settings);

  const savePreset = () => {
    const label = presetName.trim();
    if (!label) return;
    void saveCustomPreset(label).then(() => {
      setPresetName('');
      setNaming(false);
    }).catch(() => undefined);
  };

  return (
    <Sheet labelledBy="equalizer-title" size="full" onClose={onClose}>
      <div className="flex min-h-full flex-col gap-4 px-4 pb-8 pt-2">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <h2 id="equalizer-title" className="flex items-center gap-2 text-xl font-semibold">
              <SlidersHorizontal size={19} aria-hidden="true" className="text-[var(--accent-music)]" />
              Equalizer
            </h2>
            <p className="truncate text-xs text-[var(--muted)]">{currentPreset?.label ?? 'Custom'} · {active ? 'On' : 'Off'}</p>
          </div>
          <button
            type="button"
            aria-pressed={settings.bypass}
            onClick={() => void setBypass(!settings.bypass).catch(() => undefined)}
            className={clsx(
              'min-h-11 rounded-xl border px-3 text-xs font-semibold',
              settings.bypass
                ? 'border-[var(--warning)] text-[var(--warning)]'
                : 'border-[var(--border)] text-[var(--muted)] hover:bg-[var(--hover)]',
            )}
          >
            A/B
          </button>
          <button
            type="button"
            role="switch"
            aria-checked={active}
            aria-label="Equalizer"
            onClick={() => void setEnabled(!active).catch(() => undefined)}
            className={clsx(
              'relative h-8 w-14 shrink-0 rounded-full border transition-colors',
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

        <button
          type="button"
          onClick={() => setPanel('output')}
          className="inline-flex min-h-9 w-fit items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 text-xs text-[var(--muted)]"
        >
          <Headphones size={14} aria-hidden="true" />
          {EQ_OUTPUT_LABELS[settings.output]}
        </button>

        <VerticalBands
          gains={settings.gains}
          spectrum={spectrum}
          onCommit={(gains) => void setBands(gains).catch(() => undefined)}
        />

        {panel === 'effects' && (
          <section aria-label="Effects" className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3">
            <div className="flex items-center justify-between">
              <h3 className="og-section-label text-sm">Effects</h3>
              <button type="button" aria-label="Close effects" onClick={() => setPanel(null)} className="grid size-9 place-items-center rounded-full hover:bg-[var(--hover)]">
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            <ul className="grid gap-3 sm:grid-cols-3">
              <EffectSlider label="Bass" value={settings.bassBoost} onChange={(value) => void setEffect('bassBoost', value).catch(() => undefined)} />
              <EffectSlider label="Space" value={settings.virtualizer} onChange={(value) => void setEffect('virtualizer', value).catch(() => undefined)} />
              <EffectSlider label="Loudness" value={settings.loudness} onChange={(value) => void setEffect('loudness', value).catch(() => undefined)} />
            </ul>
            <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
              {EQ_REVERB_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  aria-pressed={settings.reverb === preset}
                  onClick={() => void setReverb(preset as ReverbPreset).catch(() => undefined)}
                  className={clsx(
                    'min-h-10 shrink-0 rounded-full border px-3 text-sm',
                    settings.reverb === preset
                      ? 'border-[var(--accent-music)] bg-[var(--accent-music-soft)] font-semibold'
                      : 'border-[var(--border)] text-[var(--muted)]',
                  )}
                >
                  {EQ_REVERB_LABELS[preset]}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-2.5">
              <span
                aria-hidden="true"
                className="size-2.5 shrink-0 rounded-full"
                style={{
                  backgroundColor: risk === 'high'
                    ? 'var(--danger)'
                    : risk === 'medium'
                      ? 'var(--accent-music)'
                      : 'var(--muted-2)',
                }}
              />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">Headroom guard</p>
                <p className="text-[11px] text-[var(--muted)]">
                  {risk === 'low'
                    ? 'Plenty of room. No trim needed.'
                    : `${risk === 'high' ? 'High boost' : 'Raised boost'} · ${trimDb > 0 ? `${trimDb} dB trim` : 'guard off'}`}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.autoHeadroom}
                aria-label="Headroom guard"
                onClick={() => void setAutoHeadroom(!settings.autoHeadroom).catch(() => undefined)}
                className={clsx(
                  'flex h-8 w-14 shrink-0 items-center rounded-full border px-1 transition-colors',
                  settings.autoHeadroom
                    ? 'border-[var(--accent-music)] bg-[var(--accent-music-soft)]'
                    : 'border-[var(--border-2)] bg-[var(--surface-3)]',
                )}
              >
                <span
                  aria-hidden="true"
                  className={clsx(
                    'size-6 rounded-full bg-[var(--surface)] shadow-sm transition-transform',
                    settings.autoHeadroom ? 'translate-x-6' : 'translate-x-0',
                  )}
                />
              </button>
            </div>
          </section>
        )}

        {panel === 'output' && (
          <section aria-label="Output profile" className="space-y-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3">
            <div className="flex items-center justify-between">
              <h3 className="og-section-label text-sm">Output</h3>
              <button type="button" aria-label="Close output" onClick={() => setPanel(null)} className="grid size-9 place-items-center rounded-full hover:bg-[var(--hover)]">
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {EQ_OUTPUT_PROFILES.map((profile) => (
                <button
                  key={profile}
                  type="button"
                  aria-pressed={settings.output === profile}
                  onClick={() => void setOutput(profile as OutputProfile).catch(() => undefined)}
                  className={clsx(
                    'flex min-h-11 items-center justify-between gap-2 rounded-xl border px-3 text-sm',
                    settings.output === profile
                      ? 'border-[var(--accent-music)] bg-[var(--accent-music-soft)] font-semibold'
                      : 'border-[var(--border)] text-[var(--muted)]',
                  )}
                >
                  {EQ_OUTPUT_LABELS[profile]}
                  {settings.output === profile && <Check size={15} aria-hidden="true" />}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => void rememberOutput().catch(() => undefined)}
              className="min-h-11 w-full rounded-xl border border-[var(--border)] px-4 text-sm font-medium hover:bg-[var(--hover)]"
            >
              {remembered
                ? `Update ${EQ_OUTPUT_LABELS[settings.output]} sound`
                : `Remember this sound for ${EQ_OUTPUT_LABELS[settings.output]}`}
            </button>
            {remembered && (
              <>
                <p className="text-[11px] leading-relaxed text-[var(--muted-2)]">
                  Restored automatically when this output returns.
                </p>
                <button
                  type="button"
                  onClick={() => void forgetOutput().catch(() => undefined)}
                  className="min-h-10 w-full rounded-xl text-sm text-[var(--muted)] hover:bg-[var(--hover)]"
                >
                  Forget saved sound
                </button>
              </>
            )}
          </section>
        )}

        <section aria-label="Presets" className="space-y-2">
          {naming ? (
            <form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); savePreset(); }}>
              <input
                autoFocus
                value={presetName}
                maxLength={24}
                onChange={(event) => setPresetName(event.target.value)}
                aria-label="Preset name"
                placeholder="Preset name"
                className="min-h-11 min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 text-sm outline-none"
              />
              <button type="submit" className="min-h-11 rounded-xl og-glass-btn px-4 text-sm font-semibold text-[var(--bg)]">Save</button>
              <button type="button" onClick={() => setNaming(false)} aria-label="Cancel naming" className="grid size-11 place-items-center rounded-xl border border-[var(--border)]">
                <X size={16} aria-hidden="true" />
              </button>
            </form>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <PresetCard label="Custom" icon={SlidersHorizontal} selected={settings.preset === 'custom'} onClick={() => void markCustom().catch(() => undefined)} />
              <PresetCard label="Save sound" icon={Sparkles} onClick={() => setNaming(true)} />
              {EQ_PRESETS.map((preset) => (
                <PresetCard
                  key={preset.id}
                  label={preset.label}
                  icon={PRESET_ICONS[preset.id] ?? AudioLines}
                  selected={settings.preset === preset.id}
                  onClick={() => void setPreset(preset.id).catch(() => undefined)}
                />
              ))}
              {settings.customPresets.map((preset) => (
                <PresetCard
                  key={preset.id}
                  label={preset.label}
                  icon={SlidersHorizontal}
                  selected={settings.preset === preset.id}
                  onClick={() => void loadCustomPreset(preset.id).catch(() => undefined)}
                  onDelete={() => void deleteCustomPreset(preset.id).catch(() => undefined)}
                />
              ))}
              <PresetCard label="Effects" icon={Waves} tone={panel === 'effects'} onClick={() => setPanel(panel === 'effects' ? null : 'effects')} />
              <PresetCard label="Output" icon={Headphones} tone={panel === 'output'} onClick={() => setPanel(panel === 'output' ? null : 'output')} />
            </div>
          )}
        </section>

        {saving && <p className="text-xs text-[var(--muted)]">Saving…</p>}
        {error && <p role="alert" className="text-xs text-[var(--danger)]">{error}</p>}
      </div>
    </Sheet>
  );
}

/** Re-exported for screens that show the saved sound without the sheet. */
export type { EqualizerSettings };
