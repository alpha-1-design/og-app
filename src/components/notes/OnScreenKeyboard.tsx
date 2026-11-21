import { useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ChevronUp, Delete, Settings2 } from 'lucide-react';
import { LETTER_ROWS, NUMBER_ROW, SYMBOL_ROWS, type KeyDef } from '../../modules/notes/keyboardLayout';
import { WordPredictor, contextAt } from '../../modules/notes/prediction';
import { useKeyboardStore, type KeySize } from '../../store/useKeyboardStore';

interface OnScreenKeyboardProps {
  getText: () => string;
  getCaret: () => number;
  corpus: string;
  position: 'left' | 'right';
  split: boolean;
  onInsert(text: string): void;
  onSuggest(word: string): void;
  onBackspace(): void;
  onEnter(): void;
  onMove(delta: number): void;
}

type Layer = 'letters' | 'symbols';
type ShiftMode = 'off' | 'on' | 'caps';

export function OnScreenKeyboard({
  getText,
  getCaret,
  corpus,
  position,
  split,
  onInsert,
  onSuggest,
  onBackspace,
  onEnter,
  onMove,
}: OnScreenKeyboardProps) {
  const keyboard = useKeyboardStore((state) => state.keyboard);
  const update = useKeyboardStore((state) => state.update);
  const [layer, setLayer] = useState<Layer>('letters');
  const [shift, setShift] = useState<ShiftMode>('off');
  const [alternate, setAlternate] = useState<KeyDef | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const alternateTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressed = useRef(false);

  const predictor = useMemo(() => {
    const trained = new WordPredictor();
    trained.train(corpus);
    return trained;
  }, [corpus]);

  const { prefix, previousWord } = contextAt(getText(), getCaret());
  const suggestions = useMemo(
    () => (prefix.length >= 2 ? predictor.suggest(prefix, previousWord) : []),
    [predictor, prefix, previousWord],
  );

  const buzz = () => {
    if (keyboard.haptics && typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(8);
  };

  const press = (definition: KeyDef) => {
    buzz();
    const isChar = /^[a-zA-Z]$/.test(definition.value);
    const output = isChar && shift !== 'off' ? definition.value.toUpperCase() : definition.value;
    onInsert(output);
    if (shift === 'on') setShift('off');
  };

  const rows = layer === 'letters' ? LETTER_ROWS : SYMBOL_ROWS;
  const letterSize: Record<KeySize, string> = {
    comfortable: 'h-11 text-base',
    compact: 'h-9 text-sm',
  };

  const renderKey = (definition: KeyDef) => {
    const wide = definition.width === 'space' || definition.label === 'shift' || definition.label === 'backspace' || definition.label === 'enter';
    const widthClass = definition.width === 'space' ? 'flex-[5]' : definition.label === 'enter' ? 'flex-[2]' : wide ? 'flex-[1.5]' : 'flex-1';
    // The key caps must follow the shift state, not just the inserted text:
    // a highlighted shift key over lowercase letters reads as a broken keyboard.
    const isLetter = /^[a-zA-Z]$/.test(definition.value);
    const keyLabel = isLetter && shift !== 'off' ? definition.value.toUpperCase() : definition.label;
    return (
      <button
        key={definition.label}
        type="button"
        aria-label={keyLabel}
        onClick={() => {
          if (longPressed.current) {
            longPressed.current = false;
            return;
          }
          press(definition);
        }}
        onPointerDown={() => {
          longPressed.current = false;
          if (!definition.alternates) return;
          alternateTimer.current = window.setTimeout(() => {
            longPressed.current = true;
            setAlternate(definition);
          }, 320);
        }}
        onPointerUp={() => {
          if (alternateTimer.current) window.clearTimeout(alternateTimer.current);
          alternateTimer.current = null;
        }}
        onPointerLeave={() => {
          if (alternateTimer.current) window.clearTimeout(alternateTimer.current);
          alternateTimer.current = null;
          if (!longPressed.current) setAlternate(null);
        }}
        className={`${widthClass} ${letterSize[keyboard.keySize]} m-0.5 flex items-center justify-center rounded-lg border border-[var(--og-border)] bg-[var(--og-surface)] font-medium text-[var(--og-text)] shadow-sm transition-transform active:scale-95`}
      >
        {definition.label === ' ' ? '' : keyLabel}
      </button>
    );
  };

  return (
    <section
      aria-label="On-screen keyboard"
      style={{ paddingBottom: 'var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px))' }}
      className={`flex flex-none flex-col bg-[var(--og-surface-2)] ${
        split ? `${position === 'left' ? 'border-r' : 'border-l'} w-[44%] max-w-105 border-[var(--og-border)]` : 'border-t border-[var(--og-border)]'
      }`}
    >
      {suggestions.length > 0 && (
        <div className="flex gap-1 overflow-x-auto px-2 py-1">
          {suggestions.map((word) => (
            <button
              key={word}
              type="button"
              onClick={() => {
                buzz();
                onSuggest(word);
              }}
              className="flex-none rounded-full border border-[var(--og-border)] bg-[var(--og-surface)] px-3 py-1 text-xs text-[var(--og-text)]"
            >
              {word}
            </button>
          ))}
        </div>
      )}

      {alternate?.alternates && (
        <div className="flex gap-1 px-2 pb-1">
          {alternate.alternates.map((variant) => (
            <button
              key={variant}
              type="button"
              onClick={() => {
                buzz();
                onInsert(variant);
                longPressed.current = false;
                setAlternate(null);
              }}
              className="rounded-lg border border-[var(--og-accent)] bg-[var(--og-accent-soft)] px-3 py-1 text-sm text-[var(--accent-ink)]"
            >
              {variant}
            </button>
          ))}
        </div>
      )}

      {keyboard.numbersRow && <div className="flex px-1 pt-1">{NUMBER_ROW.map(renderKey)}</div>}
      {rows.map((row) => (
        <div className="flex px-1" key={row.map((entry) => entry.label).join('')}>
          {row.map(renderKey)}
        </div>
      ))}

      <div className="flex px-1 py-1">
        <button
          type="button"
          aria-label={shift === 'off' ? 'Shift' : shift === 'on' ? 'Shift on' : 'Caps lock'}
          aria-pressed={shift !== 'off'}
          title={shift === 'off' ? 'Shift' : shift === 'on' ? 'Shift on' : 'Caps lock'}
          onClick={() => {
            buzz();
            setShift((mode) => (mode === 'off' ? 'on' : mode === 'on' ? 'caps' : 'off'));
          }}
          className={`m-0.5 flex h-11 flex-[1.5] items-center justify-center rounded-lg border ${
            shift !== 'off'
              ? 'border-[var(--og-accent)] bg-[var(--og-accent-soft)] text-[var(--accent-ink)]'
              : 'border-[var(--og-border)] bg-[var(--og-surface)] text-[var(--og-text)]'
          } ${keyboard.keySize === 'compact' ? 'h-9' : ''}`}
        >
          <ChevronUp size={18} className={shift === 'caps' ? 'fill-current' : ''} />
          {shift === 'caps' && <span className="ml-1 text-[10px] font-semibold uppercase tracking-wide">caps</span>}
        </button>
        {renderKey({ label: 'space', value: ' ', width: 'space' })}
        <button
          type="button"
          aria-label="Backspace"
          onClick={() => {
            buzz();
            onBackspace();
          }}
          className={`m-0.5 flex flex-[1.5] items-center justify-center rounded-lg border border-[var(--og-border)] bg-[var(--og-surface)] text-[var(--og-text)] ${keyboard.keySize === 'compact' ? 'h-9' : 'h-11'}`}
        >
          <Delete size={17} />
        </button>
        <button
          type="button"
          aria-label="New line"
          onClick={() => {
            buzz();
            onEnter();
          }}
          className={`m-0.5 flex flex-[1.5] items-center justify-center rounded-lg border border-[var(--og-accent)] bg-[var(--og-accent)] text-white ${keyboard.keySize === 'compact' ? 'h-9' : 'h-11'}`}
        >
          ↵
        </button>
      </div>

      <div className="flex items-center gap-1 px-1 pb-1">
        <button
          type="button"
          onClick={() => {
            buzz();
            setLayer((current) => (current === 'letters' ? 'symbols' : 'letters'));
          }}
          className="rounded-lg border border-[var(--og-border)] bg-[var(--og-surface)] px-2.5 py-1 text-xs text-[var(--og-text)]"
        >
          {layer === 'letters' ? '?#' : 'ABC'}
        </button>
        <button
          type="button"
          aria-label="Move caret left"
          onClick={() => onMove(-1)}
          className="rounded-lg border border-[var(--og-border)] bg-[var(--og-surface)] p-1.5 text-[var(--og-text)]"
        >
          <ArrowLeft size={14} />
        </button>
        <button
          type="button"
          aria-label="Move caret right"
          onClick={() => onMove(1)}
          className="rounded-lg border border-[var(--og-border)] bg-[var(--og-surface)] p-1.5 text-[var(--og-text)]"
        >
          <ArrowRight size={14} />
        </button>
        <div className="relative ml-auto">
          <button
            type="button"
            aria-label="Keyboard settings"
            onClick={() => setSettingsOpen((open) => !open)}
            className="rounded-lg border border-[var(--og-border)] bg-[var(--og-surface)] p-1.5 text-[var(--og-text)]"
          >
            <Settings2 size={14} />
          </button>
          {settingsOpen && (
            <>
              <button
                type="button"
                aria-label="Close keyboard settings"
                className="fixed inset-0 z-10 cursor-default"
                onClick={() => setSettingsOpen(false)}
              />
              <div className="absolute bottom-0 right-0 z-20 mb-8 w-56 rounded-xl border border-[var(--og-border)] bg-[var(--og-surface)] p-2 shadow-[var(--og-shadow)]">
                <SettingToggle label="Number row" value={keyboard.numbersRow} onChange={(value) => void update({ numbersRow: value })} />
                <SettingToggle label="Key vibration" value={keyboard.haptics} onChange={(value) => void update({ haptics: value })} />
                <div className="mt-1 flex items-center justify-between gap-2 px-1 py-1.5">
                  <span className="text-xs text-[var(--muted)]">Key size</span>
                  <div className="flex gap-1">
                    {(['comfortable', 'compact'] as const).map((size) => (
                      <button
                        key={size}
                        type="button"
                        aria-pressed={keyboard.keySize === size}
                        onClick={() => void update({ keySize: size })}
                        className={`rounded-lg px-2 py-1 text-xs capitalize ${keyboard.keySize === size ? 'bg-[var(--accent-soft)] text-[var(--accent-ink)]' : 'text-[var(--muted)]'}`}
                      >
                        {size}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 px-1 py-1.5">
                  <span className="text-xs text-[var(--muted)]">Note pad side (landscape)</span>
                  <div className="flex gap-1">
                    {(['left', 'right'] as const).map((side) => (
                      <button
                        key={side}
                        type="button"
                        aria-pressed={keyboard.side === side}
                        onClick={() => void update({ side })}
                        className={`rounded-lg px-2 py-1 text-xs capitalize ${keyboard.side === side ? 'bg-[var(--accent-soft)] text-[var(--accent-ink)]' : 'text-[var(--muted)]'}`}
                      >
                        {side}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}

function SettingToggle({ label, value, onChange }: { label: string; value: boolean; onChange: (value: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-2 px-1 py-1.5">
      <span className="text-xs text-[var(--muted)]">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={value}
        aria-label={label}
        onClick={() => onChange(!value)}
        className={`relative h-5 w-9 flex-none rounded-full transition-colors ${value ? 'bg-[var(--accent)]' : 'bg-[var(--surface-3)]'}`}
      >
        <span className={`absolute top-0.5 size-4 rounded-full bg-white shadow transition-transform ${value ? 'translate-x-4' : 'translate-x-0.5'}`} />
      </button>
    </div>
  );
}
