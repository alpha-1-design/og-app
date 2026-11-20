import { useEffect, useRef, useState } from 'react';
import { useBackClose } from '../../services/backNavigation';
import { ChevronLeft, ChevronRight, Minus, Palette, Plus, Search, Volume2, VolumeX, X } from 'lucide-react';
import type { OgItem } from '../../types/OgItem';
import { extractPageText, findInPdf, loadPdf, renderPage, type LoadedPdf } from '../../services/pdfDocument';
import {
  buildCitation,
  citationSourceFrom,
  type CitationEntry,
  type CitationStyle,
} from '../../services/citations';
import type { ReadingMark } from './readingMarks';
import { READER_THEME_ORDER, READER_THEMES, loadReaderTheme, saveReaderTheme, type ReaderThemeId } from './readerThemes';

interface DocumentReaderProps {
  item: OgItem;
  bytes: ArrayBuffer | null;
  initialPage?: number;
  initialMarks?: ReadingMark[];
  initialCitations?: CitationEntry[];
  onProgress?: (page: number, marks: ReadingMark[], citations: CitationEntry[]) => void;
  onClose: (page: number, marks: ReadingMark[], citations: CitationEntry[]) => void;
}

type ReaderStatus = 'loading' | 'ready' | 'error';

export function DocumentReader({
  item,
  bytes,
  initialPage = 1,
  initialMarks = [],
  initialCitations = [],
  onProgress,
  onClose,
}: DocumentReaderProps) {
  const [pdf, setPdf] = useState<LoadedPdf | null>(null);
  const [page, setPage] = useState(initialPage);
  const [zoom, setZoom] = useState(1);
  const [fitScale, setFitScale] = useState(1);
  const [status, setStatus] = useState<ReaderStatus>('loading');
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchMessage, setSearchMessage] = useState('');
  const [searchDirection, setSearchDirection] = useState<1 | -1>(1);
  const searchRequest = useRef(0);
  const lastSearch = useRef<{ query: string; direction: 1 | -1; page: number } | null>(null);
  const [marks, setMarks] = useState<ReadingMark[]>(initialMarks);
  const [markDraft, setMarkDraft] = useState('');
  const [marksOpen, setMarksOpen] = useState(false);
  const [citations, setCitations] = useState<CitationEntry[]>(initialCitations);
  const [citeOpen, setCiteOpen] = useState(false);
  const [citeStyle, setCiteStyle] = useState<CitationStyle>('abnt');
  const [speaking, setSpeaking] = useState(false);
  const [themeId, setThemeId] = useState<ReaderThemeId>(() => loadReaderTheme());
  const [themeOpen, setThemeOpen] = useState(false);
  const [chromeVisible, setChromeVisible] = useState(true);
  const [dragDx, setDragDx] = useState(0);
  const [flipOffset, setFlipOffset] = useState(0);
  const dragRef = useRef<{ startX: number; startY: number; axis: 'x' | 'y' | null } | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef(initialPage);
  const marksRef = useRef(initialMarks);
  const citationsRef = useRef(initialCitations);
  const onProgressRef = useRef(onProgress);

  useEffect(() => {
    pageRef.current = page;
  }, [page]);

  useEffect(() => {
    onProgressRef.current = onProgress;
  }, [onProgress]);

  useEffect(() => {
    marksRef.current = marks;
  }, [marks]);

  useEffect(() => {
    citationsRef.current = citations;
  }, [citations]);

  useEffect(() => {
    if (!pdf) return;
    const timer = window.setTimeout(() => {
      onProgressRef.current?.(pageRef.current, marksRef.current, citationsRef.current);
    }, 500);
    return () => window.clearTimeout(timer);
  }, [pdf, page, marks, citations]);

  useEffect(() => () => {
    onProgressRef.current?.(pageRef.current, marksRef.current, citationsRef.current);
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (!bytes) {
      setStatus('error');
      setError('No file bytes are available through this platform path yet.');
      return;
    }
    setStatus('loading');
    loadPdf(bytes)
      .then((loaded) => {
        if (cancelled) return;
        setPdf(loaded);
        setPage(Math.min(Math.max(initialPage, 1), loaded.numPages));
        setStatus('ready');
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        setError(cause instanceof Error ? cause.message : 'This document could not be opened.');
        setStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [bytes, initialPage]);

  // Fit the page width to the reader, so phone text is readable without
  // horizontal panning. Zoom is a multiplier on top of that fit scale.
  useEffect(() => {
    if (!pdf || !containerRef.current) return;
    let cancelled = false;
    const measure = async () => {
      const pageProxy = await pdf.doc.getPage(pageRef.current);
      const base = pageProxy.getViewport({ scale: 1 });
      const width = containerRef.current?.clientWidth ?? 0;
      if (cancelled || !width || !base.width) return;
      setFitScale(Math.min(4, Math.max(0.2, (width - 24) / base.width)));
    };
    void measure();
    const observer = new ResizeObserver(() => void measure());
    observer.observe(containerRef.current);
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [pdf, page]);

  const effectiveScale = Math.min(6, Math.max(0.2, fitScale * zoom));

  useEffect(() => {
    if (!pdf || status !== 'ready' || !canvasRef.current) return;
    let cancelled = false;
    let handle: { cancel: () => void } | null = null;
    const run = async () => {
      try {
        const render = await renderPage(pdf, page, canvasRef.current as HTMLCanvasElement, effectiveScale);
        if (cancelled) {
          render.cancel();
          return;
        }
        handle = render;
        await render.done;
      } catch (cause) {
        if (cancelled || (cause instanceof Error && cause.name === 'RenderingCancelledException')) return;
        setError(cause instanceof Error ? cause.message : 'The page could not be rendered.');
        setStatus('error');
      }
    };
    void run();
    return () => {
      cancelled = true;
      handle?.cancel();
    };
  }, [pdf, page, effectiveScale, status]);

  const close = () => onClose(pageRef.current, marksRef.current, citationsRef.current);
  useBackClose(close);
  useBackClose(() => setThemeOpen(false), themeOpen);

  const theme = READER_THEMES[themeId];

  /** Turn a page with a short slide so the sheet reads as a page, not a reload. */
  const goToPage = (target: number, direction: 1 | -1) => {
    if (!pdf) return;
    const clamped = Math.min(pdf.numPages, Math.max(1, target));
    if (clamped === page) return;
    setFlipOffset(direction === 1 ? 48 : -48);
    setPage(clamped);
    window.requestAnimationFrame(() => setFlipOffset(0));
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
      if (!pdf || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || target.closest('input, textarea, select, [role="textbox"]'))) return;
      if (event.key === 'ArrowRight' || event.key === 'PageDown') void goToPage(pageRef.current + 1, 1);
      if (event.key === 'ArrowLeft' || event.key === 'PageUp') void goToPage(pageRef.current - 1, -1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const search = async (direction: 1 | -1 = searchDirection) => {
    setSearchDirection(direction);
    const needle = query.trim();
    if (!pdf || !needle) {
      setSearchMessage('Enter text to find.');
      return;
    }
    const request = ++searchRequest.current;
    setSearchMessage('Searching…');
    try {
      const previous = lastSearch.current;
      const fromPage = previous?.query === needle && previous.page === page
        ? page + direction
        : direction === -1 ? page - 1 : page;
      const found = await findInPdf(pdf, needle, fromPage, direction);
      if (request !== searchRequest.current) return;
      if (found) {
        lastSearch.current = { query: needle, direction, page: found };
        setPage(found);
        setSearchMessage(`Match on page ${found} of ${pdf.numPages}.`);
      } else {
        setSearchMessage(`No matches for “${needle}”.`);
      }
    } catch {
      if (request === searchRequest.current) setSearchMessage('Could not search this document.');
    }
  };

  const copyQuote = async () => {
    if (!pdf) return;
    const text = await extractPageText(pdf, page);
    await navigator.clipboard.writeText(text.slice(0, 500)).catch(() => undefined);
  };

  const saveMark = () => {
    const text = markDraft.trim();
    if (!text) return;
    setMarks((current) => [...current, { page, text, createdAt: Date.now() }]);
    setMarkDraft('');
  };

  const citationText = buildCitation(citationSourceFrom(item), citeStyle, page);

  const saveCitation = () =>
    setCitations((current) => [
      ...current,
      { ...citationSourceFrom(item), style: citeStyle, page, text: citationText, createdAt: Date.now() },
    ]);

  const copyCitation = () => void navigator.clipboard.writeText(citationText).catch(() => undefined);

  const toggleSpeech = () => {
    if (speaking || !pdf) {
      window.speechSynthesis?.cancel();
      setSpeaking(false);
      return;
    }
    void extractPageText(pdf, page)
      .then((text) => {
        if (!text.trim()) return;
        const utterance = new SpeechSynthesisUtterance(text.slice(0, 4000));
        utterance.onend = () => setSpeaking(false);
        utterance.onerror = () => setSpeaking(false);
        window.speechSynthesis?.speak(utterance);
        setSpeaking(true);
      })
      .catch(() => undefined);
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col pt-[var(--safe-area-top)] pb-[var(--safe-area-bottom)] pl-[var(--safe-area-left)] pr-[var(--safe-area-right)] bg-[var(--bg)]">
      <header className={`flex-none items-center gap-2 border-b border-[var(--border)] px-3 ${chromeVisible ? 'flex h-14' : 'hidden'}`}>
        <h1 className="min-w-0 flex-1 truncate text-sm font-semibold">{item.title || 'Document'}</h1>
        <button
          type="button"
          onClick={() => setSearchOpen((open) => !open)}
          aria-label="Find in document"
          aria-pressed={searchOpen}
          className="flex h-11 w-11 flex-none items-center justify-center rounded-lg border border-[var(--border)] hover:bg-[var(--hover)] sm:hidden"
        >
          <Search size={15} />
        </button>
        <label className={`items-center gap-1 ${searchOpen ? 'flex' : 'hidden'} sm:flex`}>
          <Search size={14} className="text-[var(--muted)]" />
          <input
            value={query}
            onChange={(event) => {
              searchRequest.current += 1;
              setQuery(event.target.value);
              setSearchMessage('');
              lastSearch.current = null;
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                setSearchDirection(event.shiftKey ? -1 : 1);
                void search(event.shiftKey ? -1 : 1);
              }
            }}
            placeholder="Find in document"
            aria-label="Find in document"
            className="w-32 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1.5 text-xs outline-none focus:border-[var(--accent)] sm:w-44"
          />
        </label>
        <button
          type="button"
          aria-label="Previous match"
          title="Previous match"
          disabled={!query.trim() || !pdf}
          onClick={() => void search(-1)}
          className="flex h-11 w-9 flex-none items-center justify-center rounded-lg border border-[var(--border)] hover:bg-[var(--hover)] disabled:opacity-40"
        >
          <ChevronLeft size={15} />
        </button>
        <button
          type="button"
          aria-label="Next match"
          title="Next match"
          disabled={!query.trim() || !pdf}
          onClick={() => void search(1)}
          className="flex h-11 w-9 flex-none items-center justify-center rounded-lg border border-[var(--border)] hover:bg-[var(--hover)] disabled:opacity-40"
        >
          <ChevronRight size={15} />
        </button>
        <button
          type="button"
          onClick={() => setMarksOpen((open) => !open)}
          aria-pressed={marksOpen}
          className={`min-h-11 rounded-lg border px-3 text-xs ${marksOpen ? 'border-[var(--accent)] text-[var(--accent-ink)]' : 'border-[var(--border)] hover:bg-[var(--hover)]'}`}
        >
          Marks ({marks.length})
        </button>
        <button
          type="button"
          onClick={toggleSpeech}
          aria-label={speaking ? 'Stop read-aloud' : 'Read page aloud'}
          className={`flex h-11 w-11 items-center justify-center rounded-lg border ${
            speaking ? 'border-[var(--accent)] text-[var(--accent-ink)]' : 'border-[var(--border)] hover:bg-[var(--hover)]'
          }`}
        >
          {speaking ? <VolumeX size={15} /> : <Volume2 size={15} />}
        </button>
        <button
          type="button"
          onClick={() => setCiteOpen((open) => !open)}
          aria-pressed={citeOpen}
          className={`min-h-11 rounded-lg border px-3 text-xs ${citeOpen ? 'border-[var(--accent)] text-[var(--accent-ink)]' : 'border-[var(--border)] hover:bg-[var(--hover)]'}`}
        >
          Cite
        </button>
        <button
          type="button"
          onClick={() => void copyQuote()}
          className="min-h-11 rounded-lg border border-[var(--border)] px-3 text-xs hover:bg-[var(--hover)]"
        >
          Copy quote
        </button>
        <button
          type="button"
          onClick={() => setThemeOpen(true)}
          aria-label="Page style"
          aria-haspopup="dialog"
          className="flex h-11 w-11 flex-none items-center justify-center rounded-lg border border-[var(--border)] hover:bg-[var(--hover)]"
        >
          <Palette size={16} />
        </button>
        <button
          type="button"
          onClick={close}
          aria-label="Close reader"
          className="flex h-11 w-11 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--hover)]"
        >
          <X size={18} />
        </button>
      </header>

      {searchMessage && (
        <p role="status" aria-live="polite" className="flex-none border-b border-[var(--border)] px-4 py-2 text-xs text-[var(--muted)]">
          {searchMessage}
        </p>
      )}
      <div className="flex min-h-0 flex-1">
        {citeOpen && (
          <aside className="flex w-72 flex-none flex-col border-r border-[var(--border)] p-3">
            <div className="flex gap-1">
              {(['abnt', 'apa', 'mla'] as const).map((style) => (
                <button
                  key={style}
                  type="button"
                  aria-pressed={citeStyle === style}
                  onClick={() => setCiteStyle(style)}
                  className={`rounded-lg px-2 py-1 text-xs uppercase ${citeStyle === style ? 'bg-[var(--accent-soft)] text-[var(--accent-ink)]' : 'text-[var(--muted)]'}`}
                >
                  {style}
                </button>
              ))}
            </div>
            <p className="mt-3 rounded-lg bg-[var(--surface-2)] p-2 text-xs leading-relaxed">{citationText}</p>
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={copyCitation} className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs hover:bg-[var(--hover)]">
                Copy
              </button>
              <button type="button" onClick={saveCitation} className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs hover:bg-[var(--hover)]">
                Save citation
              </button>
            </div>
            {citations.length > 0 && (
              <ul className="mt-3 min-h-0 flex-1 space-y-2 overflow-y-auto">
                {citations.map((entry, index) => (
                  <li key={`${entry.createdAt}-${index}`} className="rounded-lg border border-[var(--border)] p-2 text-[11px]">
                    <span className="font-semibold uppercase">{entry.style}</span>
                    {entry.page ? ` · p. ${entry.page}` : ''}
                    <p className="mt-1 line-clamp-2">{entry.text}</p>
                  </li>
                ))}
              </ul>
            )}
          </aside>
        )}
        {marksOpen && (
          <aside className="flex w-64 flex-none flex-col border-r border-[var(--border)] p-3">
            <div className="flex gap-2">
              <input
                value={markDraft}
                onChange={(event) => setMarkDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') saveMark();
                }}
                placeholder={`Mark on page ${page}`}
                aria-label="Mark note"
                className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1.5 text-xs outline-none focus:border-[var(--accent)]"
              />
              <button
                type="button"
                onClick={saveMark}
                disabled={!markDraft.trim()}
                className="rounded-lg border border-[var(--border)] px-3 text-xs hover:bg-[var(--hover)] disabled:opacity-50"
              >
                Save
              </button>
            </div>
            <ul className="mt-3 min-h-0 flex-1 space-y-2 overflow-y-auto">
              {marks.length === 0 && <li className="text-xs text-[var(--muted)]">No marks yet.</li>}
              {marks.map((mark, index) => (
                <li key={`${mark.createdAt}-${index}`} className="rounded-lg border border-[var(--border)] p-2">
                  <p className="line-clamp-3 text-xs">{mark.text}</p>
                  <div className="mt-2 flex items-center justify-between text-[11px] text-[var(--muted)]">
                    <button type="button" onClick={() => setPage(mark.page)} className="hover:text-[var(--accent-ink)]">
                      Page {mark.page}
                    </button>
                    <button
                      type="button"
                      aria-label="Delete mark"
                      onClick={() => setMarks((current) => current.filter((_, entry) => entry !== index))}
                      className="hover:text-[var(--danger)]"
                    >
                      <X size={12} />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </aside>
        )}
        <div
          ref={containerRef}
          className="relative flex flex-1 touch-pan-y items-start justify-center overflow-auto p-3"
          style={{ background: theme.backdrop, perspective: '1600px' }}
          onPointerDown={(event) => {
            if (zoom !== 1) return;
            dragRef.current = { startX: event.clientX, startY: event.clientY, axis: null };
          }}
          onPointerMove={(event) => {
            const drag = dragRef.current;
            if (!drag) return;
            const dx = event.clientX - drag.startX;
            const dy = event.clientY - drag.startY;
            if (!drag.axis) {
              if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
              drag.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
            }
            if (drag.axis !== 'x') return;
            setDragDx(Math.max(-160, Math.min(160, dx)));
          }}
          onPointerUp={(event) => {
            const drag = dragRef.current;
            dragRef.current = null;
            const dx = dragDx;
            setDragDx(0);
            if (!drag || zoom !== 1) return;
            if (Math.abs(dx) > 56) {
              const forward = dx < 0;
              goToPage(page + (forward ? 1 : -1), forward ? 1 : -1);
              return;
            }
            if (Math.abs(dx) > 8) return;
            // Tap the outer thirds to turn pages, the middle to clear the chrome.
            const rect = event.currentTarget.getBoundingClientRect();
            const ratio = (event.clientX - rect.left) / rect.width;
            if (ratio < 0.3) goToPage(page - 1, -1);
            else if (ratio > 0.7) goToPage(page + 1, 1);
            else setChromeVisible((visible) => !visible);
          }}
          onPointerCancel={() => {
            dragRef.current = null;
            setDragDx(0);
          }}
        >
          {status === 'loading' && <p className="text-sm text-[var(--muted)]">Rendering…</p>}
          {status === 'error' && <p className="max-w-sm text-center text-sm text-[var(--danger)]">{error}</p>}
          {status === 'ready' && (
            <div
              className="relative inline-block shrink-0"
              style={{
                transform: `translateX(${dragDx + flipOffset}px) rotateY(${dragDx / 45}deg)`,
                transformOrigin: dragDx < 0 ? 'right center' : 'left center',
                transition: dragRef.current ? 'none' : 'transform 320ms cubic-bezier(0.22, 0.61, 0.36, 1)',
                boxShadow: theme.shadow,
              }}
            >
              <canvas ref={canvasRef} className="block rounded" style={{ filter: theme.filter }} aria-label={`Page ${page}`} />
              {theme.texture && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded"
                  style={{ backgroundImage: theme.texture, mixBlendMode: 'multiply' }}
                />
              )}
              {/* Spine shading on the leading edge, so a page reads as a sheet. */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-0 w-5 rounded-l"
                style={{ background: 'linear-gradient(90deg, rgba(0,0,0,0.18), transparent)' }}
              />
            </div>
          )}
        </div>
      </div>

      <div className="h-0.5 flex-none bg-[var(--border)]" aria-hidden="true">
        <div
          className="h-full bg-[var(--accent-ink)] transition-[width] duration-300"
          style={{ width: `${pdf ? Math.min(100, (page / pdf.numPages) * 100) : 0}%` }}
        />
      </div>
      <footer className={`flex-none items-center justify-between border-t border-[var(--border)] px-3 ${chromeVisible ? 'flex h-14' : 'hidden'}`}>
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="Previous page"
            disabled={!pdf || page <= 1}
            onClick={() => goToPage(page - 1, -1)}
            className="flex h-11 w-11 items-center justify-center rounded-lg hover:bg-[var(--hover)] disabled:opacity-40"
          >
            <ChevronLeft size={18} />
          </button>
          <span className="min-w-16 text-center text-xs tabular-nums text-[var(--muted)]">
            {pdf ? `${page} / ${pdf.numPages}` : '—'}
          </span>
          <button
            type="button"
            aria-label="Next page"
            disabled={!pdf || page >= pdf.numPages}
            onClick={() => goToPage(page + 1, 1)}
            className="flex h-11 w-11 items-center justify-center rounded-lg hover:bg-[var(--hover)] disabled:opacity-40"
          >
            <ChevronRight size={18} />
          </button>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="Zoom out"
            onClick={() => setZoom((current) => Math.max(0.5, Number((current - 0.25).toFixed(2))))}
            className="flex h-11 w-11 items-center justify-center rounded-lg hover:bg-[var(--hover)]"
          >
            <Minus size={16} />
          </button>
          <button
            type="button"
            onClick={() => setZoom(1)}
            aria-label="Fit page to screen width"
            className="min-h-11 min-w-14 rounded-lg px-1 text-center text-xs tabular-nums text-[var(--muted)] hover:bg-[var(--hover)]"
          >
            {zoom === 1 ? 'Fit' : `${Math.round(zoom * 100)}%`}
          </button>
          <button
            type="button"
            aria-label="Zoom in"
            onClick={() => setZoom((current) => Math.min(4, Number((current + 0.25).toFixed(2))))}
            className="flex h-11 w-11 items-center justify-center rounded-lg hover:bg-[var(--hover)]"
          >
            <Plus size={16} />
          </button>
        </div>
      </footer>

      {themeOpen && (
        <div className="fixed inset-0 z-[60] bg-[var(--scrim)]" role="presentation" onClick={() => setThemeOpen(false)}>
          <section
            role="dialog"
            aria-modal="true"
            aria-label="Page style"
            onClick={(event) => event.stopPropagation()}
            className="absolute inset-x-3 bottom-3 mx-auto max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 pb-[calc(var(--safe-area-bottom)+16px)] shadow-xl"
          >
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-semibold">Page style</h2>
              <button type="button" aria-label="Close page style" onClick={() => setThemeOpen(false)} className="grid size-10 place-items-center rounded-lg text-[var(--muted)] hover:bg-[var(--hover)]">
                <X size={16} />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {READER_THEME_ORDER.map((id) => {
                const option = READER_THEMES[id];
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={themeId === id}
                    onClick={() => {
                      setThemeId(id);
                      saveReaderTheme(id);
                    }}
                    className={`rounded-xl border p-1.5 text-left transition-colors ${themeId === id ? 'border-[var(--accent-ink)]' : 'border-[var(--border)] hover:bg-[var(--hover)]'}`}
                  >
                    <span className="relative block h-20 overflow-hidden rounded-lg" style={{ background: option.backdrop }}>
                      <span className="absolute inset-x-2 inset-y-2 block rounded" style={{ background: '#fdfbf4', filter: option.filter, boxShadow: option.shadow }} />
                      {option.texture && (
                        <span aria-hidden="true" className="absolute inset-0" style={{ backgroundImage: option.texture, mixBlendMode: 'multiply' }} />
                      )}
                    </span>
                    <span className="mt-1.5 block truncate text-xs font-medium">{option.label}</span>
                  </button>
                );
              })}
            </div>
            <p className="mt-3 text-xs leading-relaxed text-[var(--muted)]">
              Swipe sideways, or tap the left or right third of the page, to turn it. Tap the middle to hide the controls. The style only changes how the page is shown — the document itself is untouched.
            </p>
          </section>
        </div>
      )}
    </div>
  );
}