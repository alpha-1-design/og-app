import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { clsx } from 'clsx';
import { LoaderCircle } from 'lucide-react';
import { extractReadingText, renderPage, type LoadedPdf } from '../../services/pdfDocument';
import { READER_TYPEFACES, type ReaderPreferences, type ReaderTheme } from './readerThemes';

function PageRolls() {
  const roll =
    'linear-gradient(90deg, #7d5828 0%, #d9b878 28%, #f5e4bd 55%, #c79c5c 82%, #715020 100%)';
  return (
    <>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -left-3 inset-y-1 w-4 rounded-full"
        style={{ background: roll, boxShadow: '0 8px 18px -8px rgba(40, 24, 6, 0.7)' }}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -right-3 inset-y-1 w-4 rounded-full"
        style={{ background: roll, boxShadow: '0 8px 18px -8px rgba(40, 24, 6, 0.7)' }}
      />
    </>
  );
}

function ThemeTexture({ theme }: { theme: ReaderTheme }) {
  if (!theme.texture) return null;
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 rounded"
      style={{
        backgroundImage: theme.texture,
        mixBlendMode: theme.id === 'night' || theme.id === 'dusk' ? 'screen' : 'multiply',
      }}
    />
  );
}

export function ReaderCanvasPage({
  pdf,
  pageNumber,
  scale,
  theme,
  label,
  className = '',
}: {
  pdf: LoadedPdf;
  pageNumber: number;
  scale: number;
  theme: ReaderTheme;
  label: string;
  className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    let cancelled = false;
    let handle: { cancel: () => void } | null = null;

    const run = async () => {
      try {
        const render = await renderPage(pdf, pageNumber, canvas, scale);
        if (cancelled) {
          render.cancel();
          return;
        }
        handle = render;
        await render.done;
      } catch (cause) {
        if (cancelled || (cause instanceof Error && cause.name === 'RenderingCancelledException')) return;
        // The reader's own error boundary handles load failures; a missing
        // underlay during a page turn should simply stay blank.
      }
    };
    void run();
    return () => {
      cancelled = true;
      handle?.cancel();
    };
  }, [pdf, pageNumber, scale]);

  return (
    <div
      className={clsx('relative inline-block shrink-0 overflow-visible', className)}
      style={{ boxShadow: theme.shadow }}
    >
      <canvas
        ref={canvasRef}
        aria-label={label}
        className="relative block rounded bg-white"
        style={{ filter: theme.filter }}
      />
      <ThemeTexture theme={theme} />
      {theme.layout === 'scroll' ? <PageRolls /> : null}
      {theme.layout === 'sheet' ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 w-5 rounded-l"
          style={{ background: 'linear-gradient(90deg, rgba(0,0,0,0.18), transparent)' }}
        />
      ) : null}
    </div>
  );
}

export function ReaderTextPage({
  pdf,
  pageNumber,
  theme,
  preferences,
  label,
  className = '',
  text: suppliedText,
}: {
  pdf: LoadedPdf;
  pageNumber: number;
  theme: ReaderTheme;
  preferences: ReaderPreferences;
  label: string;
  className?: string;
  text?: string | null;
}) {
  const [text, setText] = useState<string | null>(suppliedText ?? null);

  useEffect(() => {
    if (suppliedText !== undefined) {
      setText(suppliedText);
      return undefined;
    }
    let cancelled = false;
    setText(null);
    extractReadingText(pdf, pageNumber)
      .then((value) => {
        if (!cancelled) setText(value);
      })
      .catch(() => {
        if (!cancelled) setText('');
      });
    return () => {
      cancelled = true;
    };
  }, [pdf, pageNumber, suppliedText]);

  const face = READER_TYPEFACES[preferences.typeface];
  const fontFamily =
    preferences.typeface === 'classic' && theme.fontFamily ? theme.fontFamily : face.fontFamily;
  const letterSpacing = preferences.typeface === 'classic' && theme.letterSpacing
    ? theme.letterSpacing
    : face.letterSpacing;
  const paragraphs = text ? text.split(/\n\s*\n/).filter((part) => part.trim()) : [];
  const horizontalPadding = theme.layout === 'scroll' ? 'clamp(2.5rem, 10vw, 5rem)' : 'clamp(1.25rem, 5vw, 3rem)';

  return (
    <div
      aria-label={label}
      data-reader-text="true"
      className={clsx('relative shrink-0 overflow-hidden rounded', className)}
      style={{ background: theme.surface, color: theme.text, boxShadow: theme.shadow }}
    >
      <ThemeTexture theme={theme} />
      {theme.layout === 'scroll' ? <PageRolls /> : null}
      <div
        className="relative mx-auto max-w-[68ch]"
        style={{
          paddingLeft: horizontalPadding,
          paddingRight: horizontalPadding,
          paddingTop: 'clamp(1.5rem, 5vw, 3rem)',
          paddingBottom: 'clamp(1.5rem, 5vw, 3rem)',
        }}
      >
        {text === null ? (
          <p className="flex min-h-40 items-center justify-center gap-2 text-sm" style={{ color: theme.muted }}>
            <LoaderCircle aria-hidden="true" size={18} className="animate-spin" />
            Preparing reading view…
          </p>
        ) : paragraphs.length === 0 ? (
          <p className="text-sm leading-relaxed" style={{ color: theme.muted }}>
            This page has no selectable text. Switch to Page view to read the original layout.
          </p>
        ) : (
          paragraphs.map((paragraph, index) => (
            <p
              key={index}
              className="mb-[1.1em] last:mb-0"
              style={{
                fontFamily,
                fontSize: `${preferences.fontSize}px`,
                lineHeight: preferences.lineHeight,
                letterSpacing,
                whiteSpace: 'pre-wrap',
                overflowWrap: 'break-word',
                fontKerning: 'normal',
              }}
            >
              {paragraph}
            </p>
          ))
        )}
      </div>
    </div>
  );
}

const CONTINUOUS_PAGE_LIMIT = 120;

/**
 * Continuous reading: one scrollable stream of reflowed pages. It is capped
 * so a very large PDF cannot trigger thousands of worker text requests at
 * once; page view remains the honest fallback for the full document.
 */
export interface ReaderContinuousHandle {
  goToPage: (page: number, direction?: 1 | -1) => void;
}

interface ContinuousRoll {
  from: number;
  to: number;
  direction: 1 | -1;
}

export const ReaderContinuousView = forwardRef<ReaderContinuousHandle, {
  pdf: LoadedPdf;
  theme: ReaderTheme;
  preferences: ReaderPreferences;
  startPage: number;
  onPageChange: (page: number) => void;
}>(function ReaderContinuousView({
  pdf,
  theme,
  preferences,
  startPage,
  onPageChange,
}, ref) {
  const [texts, setTexts] = useState<Record<number, string>>({});
  const [readyPages, setReadyPages] = useState(0);
  const [roll, setRoll] = useState<ContinuousRoll | null>(null);
  const rollRef = useRef<ContinuousRoll | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const onPageChangeRef = useRef(onPageChange);
  const pageRef = useRef(startPage);
  const rollTimer = useRef<number | null>(null);
  const limit = Math.min(pdf.numPages, CONTINUOUS_PAGE_LIMIT);
  rollRef.current = roll;

  useEffect(() => {
    onPageChangeRef.current = onPageChange;
  }, [onPageChange]);

  useEffect(() => () => {
    if (rollTimer.current !== null) window.clearTimeout(rollTimer.current);
  }, []);

  useImperativeHandle(ref, () => ({
    goToPage(target, direction) {
      const root = scrollRef.current;
      if (!root) return;
      const to = Math.min(limit, Math.max(1, Math.round(target)));
      const from = pageRef.current;
      if (to === from) return;
      const travel = direction ?? (to > from ? 1 : -1);
      pageRef.current = to;
      setRoll({ from, to, direction: travel });
      const node = root.querySelector<HTMLElement>(`[data-reader-page="${to}"]`);
      node?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      if (rollTimer.current !== null) window.clearTimeout(rollTimer.current);
      rollTimer.current = window.setTimeout(() => {
        setRoll(null);
        rollTimer.current = null;
      }, 520);
    },
  }), [limit]);


  useEffect(() => {
    let cancelled = false;
    setTexts({});
    setReadyPages(0);
    const load = async () => {
      for (let number = 1; number <= limit; number += 1) {
        try {
          const value = await extractReadingText(pdf, number);
          if (cancelled) return;
          setTexts((current) => ({ ...current, [number]: value }));
          setReadyPages(number);
        } catch {
          if (cancelled) return;
          setTexts((current) => ({ ...current, [number]: '' }));
          setReadyPages(number);
        }
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [pdf, limit]);

  useEffect(() => {
    const target = Math.min(startPage, limit);
    if (readyPages < target) return;
    pageRef.current = target;
    const node = scrollRef.current?.querySelector(`[data-reader-page="${target}"]`);
    node?.scrollIntoView({ block: 'start' });
  }, [readyPages, startPage, limit]);

  useEffect(() => {
    const root = scrollRef.current;
    if (!root || readyPages === 0) return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        let bestPage = 0;
        let bestRatio = 0;
        for (const entry of entries) {
          if (!entry.isIntersecting || entry.intersectionRatio <= bestRatio) continue;
          const value = Number((entry.target as HTMLElement).dataset.readerPage);
          if (Number.isFinite(value)) {
            bestPage = value;
            bestRatio = entry.intersectionRatio;
          }
        }
        if (bestPage > 0) {
          if (rollRef.current && rollRef.current.to !== bestPage) return;
          pageRef.current = bestPage;
          onPageChangeRef.current(bestPage);
        }
      },
      { root, threshold: [0.1, 0.3, 0.6] },
    );
    root.querySelectorAll('[data-reader-page]').forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [readyPages]);

  return (
    <div
      ref={scrollRef}
      className="absolute inset-0 overflow-y-auto overscroll-contain p-3"
      style={{ background: theme.backdrop, color: theme.text }}
    >
      {Array.from({ length: limit }, (_, index) => index + 1).map((number) => (
        <section
          key={number}
          data-reader-page={number}
          className={clsx('mx-auto mb-4 max-w-[720px]', roll && (roll.from === number || roll.to === number) && 'will-change-transform')}
          style={
            roll && roll.from === number
              ? { animation: `${roll.direction === 1 ? 'og-roll-up' : 'og-roll-down'} 460ms cubic-bezier(0.2, 0.8, 0.2, 1) both` }
              : roll && roll.to === number
                ? { animation: `${roll.direction === 1 ? 'og-roll-in-up' : 'og-roll-in-down'} 460ms cubic-bezier(0.2, 0.8, 0.2, 1) both` }
                : undefined
          }
        >
          <p className="mb-1 px-1 text-[11px] uppercase tracking-wide opacity-60">Page {number}</p>
          <ReaderTextPage
            pdf={pdf}
            pageNumber={number}
            theme={theme}
            preferences={preferences}
            label={`Continuous page ${number}`}
            text={texts[number] ?? null}
            className="w-full"
          />
        </section>
      ))}
      {pdf.numPages > limit ? (
        <p className="mx-auto max-w-md rounded-lg p-4 text-center text-xs opacity-70">
          Continuous view covers the first {limit} pages so large documents stay responsive.
          Switch to Original page for the full document.
        </p>
      ) : null}
    </div>
  );
});
