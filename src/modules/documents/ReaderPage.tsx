import { useEffect, useRef, useState } from 'react';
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
}: {
  pdf: LoadedPdf;
  pageNumber: number;
  theme: ReaderTheme;
  preferences: ReaderPreferences;
  label: string;
  className?: string;
}) {
  const [text, setText] = useState<string | null>(null);

  useEffect(() => {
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
  }, [pdf, pageNumber]);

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
