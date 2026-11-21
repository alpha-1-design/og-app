import { useEffect, useRef, useState } from 'react';
import { useBackClose } from '../../services/backNavigation';
import { BookOpen, Bookmark, ChevronLeft, ChevronRight, Copy, Minus, Palette, Plus, Quote, Search, Volume2, VolumeX, X } from 'lucide-react';
import type { OgItem } from '../../types/OgItem';
import { extractPageText, findInPdf, loadPdf, type LoadedPdf } from '../../services/pdfDocument';
import { ReaderCanvasPage, ReaderTextPage } from './ReaderPage';
import {
  canPanHorizontally,
  clampPage,
  fitScaleFor,
  isEdgeTurn,
  isTurnCommitted,
  pageTurnStyle,
  type ReaderTurn,
} from './readerInteraction';
import {
  buildCitation,
  citationSourceFrom,
  type CitationEntry,
  type CitationStyle,
} from '../../services/citations';
import type { ReadingMark } from './readingMarks';
import {
  READER_THEME_ORDER,
  READER_THEMES,
  READER_TYPEFACES,
  READER_TYPEFACE_ORDER,
  loadReaderPreferences,
  saveReaderPreferences,
  type ReaderPreferences,
} from './readerThemes';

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

interface ReaderDrag {
  startX: number;
  startY: number;
  startScrollLeft: number;
  axis: 'x' | 'y' | null;
  mode: 'turn' | 'pan' | null;
  pointerId: number;
}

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
  const [preferences, setPreferences] = useState<ReaderPreferences>(loadReaderPreferences);
  const [zoom, setZoom] = useState(1);
  const [fitScale, setFitScale] = useState(1);
  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });
  const [pageSize, setPageSize] = useState({ width: 0, height: 0 });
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
  const [themeOpen, setThemeOpen] = useState(false);
  const [chromeVisible, setChromeVisible] = useState(true);
  const [turn, setTurn] = useState<ReaderTurn | null>(null);
  const dragRef = useRef<ReaderDrag | null>(null);
  const turnTimer = useRef<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef(initialPage);
  const marksRef = useRef(initialMarks);
  const citationsRef = useRef(initialCitations);
  const onProgressRef = useRef(onProgress);

  const theme = READER_THEMES[preferences.themeId];
  const effectiveScale = Math.min(6, Math.max(0.12, fitScale * zoom));

  const updatePreferences = (patch: Partial<ReaderPreferences>) => {
    setPreferences((current) => {
      const next = { ...current, ...patch };
      saveReaderPreferences(next);
      return next;
    });
  };

  const clearTurnTimer = () => {
    if (turnTimer.current === null) return;
    window.clearTimeout(turnTimer.current);
    turnTimer.current = null;
  };

  const turnWidth = () => {
    if (preferences.viewMode === 'page') {
      return pageSize.width || viewportSize.width || 320;
    }
    return Math.min(viewportSize.width || 360, 720);
  };

  /** Animate to the turning point, then swap the underlying PDF page. */
  const settleTurn = (target: number, direction: 1 | -1) => {
    clearTurnTimer();
    const width = turnWidth();
    setTurn({
      direction,
      dx: direction === 1 ? -width * 0.98 : width * 0.98,
      dragging: false,
      target,
    });
    turnTimer.current = window.setTimeout(() => {
      setPage(target);
      setTurn(null);
      turnTimer.current = null;
    }, 390);
  };

  const goToPage = (target: number, direction?: 1 | -1) => {
    if (!pdf || dragRef.current?.mode === 'turn') return;
    const clamped = clampPage(target, pdf.numPages);
    if (clamped === pageRef.current) return;
    settleTurn(clamped, direction ?? (clamped > pageRef.current ? 1 : -1));
  };

  /** Search and mark jumps should not perform a theatrical turn. */
  const jumpToPage = (target: number) => {
    if (!pdf) return;
    clearTurnTimer();
    setTurn(null);
    setPage(clampPage(target, pdf.numPages));
  };

  const close = () => onClose(pageRef.current, marksRef.current, citationsRef.current);
  useBackClose(close);
  useBackClose(() => setThemeOpen(false), themeOpen);
  useBackClose(() => setCiteOpen(false), citeOpen);
  useBackClose(() => setMarksOpen(false), marksOpen);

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
    clearTurnTimer();
    window.speechSynthesis?.cancel();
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

  useEffect(() => {
    const box = containerRef.current;
    if (!box) return undefined;
    const measure = () => setViewportSize({ width: box.clientWidth, height: box.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, [status]);

  // Page fit is the default. Width fit remains available for people who read
  // a wide page by scrolling vertically through it.
  useEffect(() => {
    if (!pdf || !viewportSize.width || !viewportSize.height) return;
    let cancelled = false;
    const measure = async () => {
      try {
        const proxy = await pdf.doc.getPage(pageRef.current);
        const base = proxy.getViewport({ scale: 1 });
        const inset = theme.layout === 'scroll' ? 56 : 24;
        const width = Math.max(120, viewportSize.width - inset);
        const height = Math.max(120, viewportSize.height - 24);
        if (!cancelled) setFitScale(fitScaleFor(base.width, base.height, width, height, preferences.fitMode));
      } catch {
        /* a failed measurement keeps the last known fit */
      }
    };
    void measure();
    return () => {
      cancelled = true;
    };
  }, [pdf, page, viewportSize.width, viewportSize.height, preferences.fitMode, theme.layout]);

  useEffect(() => {
    if (!pdf) return;
    let cancelled = false;
    pdf.doc
      .getPage(page)
      .then((proxy) => {
        const viewport = proxy.getViewport({ scale: effectiveScale });
        if (!cancelled) setPageSize({ width: viewport.width, height: viewport.height });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [pdf, page, effectiveScale]);

  useEffect(() => {
    setZoom(1);
    clearTurnTimer();
    setTurn(null);
  }, [preferences.fitMode, preferences.viewMode, item.id]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
      if (!pdf || turn || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || target.closest('input, textarea, select, [role="textbox"]'))) return;
      if (event.key === 'ArrowRight' || event.key === 'PageDown') goToPage(pageRef.current + 1, 1);
      if (event.key === 'ArrowLeft' || event.key === 'PageUp') goToPage(pageRef.current - 1, -1);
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
        jumpToPage(found);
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

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!pdf || turn?.dragging) return;
    dragRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      startScrollLeft: event.currentTarget.scrollLeft,
      axis: null,
      mode: null,
      pointerId: event.pointerId,
    };
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || !pdf) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.axis) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      drag.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      if (drag.axis === 'x') event.currentTarget.setPointerCapture(drag.pointerId);
    }
    if (drag.axis !== 'x') return;

    const box = event.currentTarget;
    const rect = box.getBoundingClientRect();
    const ratio = (drag.startX - rect.left) / Math.max(1, rect.width);
    const maxScroll = box.scrollWidth - box.clientWidth;
    if (!isEdgeTurn(ratio) && canPanHorizontally(drag.startScrollLeft, maxScroll, dx)) {
      drag.mode = 'pan';
      box.scrollLeft = drag.startScrollLeft - dx;
      return;
    }

    drag.mode = 'turn';
    const direction: 1 | -1 = dx < 0 ? 1 : -1;
    const target = clampPage(pageRef.current + direction, pdf.numPages);
    if (target === pageRef.current) {
      setTurn(null);
      return;
    }
    const width = turnWidth();
    setTurn({
      direction,
      dx: Math.max(-width * 0.98, Math.min(width * 0.98, dx)),
      dragging: true,
      target,
    });
  };

  const onPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag) return;

    if (drag.mode === 'turn' && turn?.dragging) {
      const dx = event.clientX - drag.startX;
      if (isTurnCommitted(dx, turnWidth())) {
        settleTurn(turn.target, turn.direction);
      } else {
        clearTurnTimer();
        setTurn({ ...turn, dx: 0, dragging: false });
        turnTimer.current = window.setTimeout(() => {
          setTurn(null);
          turnTimer.current = null;
        }, 260);
      }
      return;
    }
    if (drag.axis !== null) return;

    // A tap on the outer thirds turns the page; the middle hides the chrome.
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientX - rect.left) / Math.max(1, rect.width);
    if (ratio < 0.3) goToPage(pageRef.current - 1, -1);
    else if (ratio > 0.7) goToPage(pageRef.current + 1, 1);
    else setChromeVisible((visible) => !visible);
  };

  const onPointerCancel = () => {
    dragRef.current = null;
    if (!turn?.dragging) return;
    clearTurnTimer();
    setTurn({ ...turn, dx: 0, dragging: false });
    turnTimer.current = window.setTimeout(() => {
      setTurn(null);
      turnTimer.current = null;
    }, 220);
  };

  const turnStyle = turn ? pageTurnStyle(turn, turnWidth()) : null;
  const underlayPage = turn ? clampPage(turn.target, pdf?.numPages ?? 1) : null;
  const surfaceStyle = preferences.viewMode === 'page'
    ? {
        width: pageSize.width || Math.max(240, viewportSize.width - 24),
        height: pageSize.height || Math.max(320, viewportSize.height - 24),
      }
    : {
        width: Math.min(viewportSize.width || 360, 720),
        minHeight: Math.max(280, viewportSize.height - 24),
      };

  const renderPageSurface = (pageNumber: number, className: string) =>
    preferences.viewMode === 'page' ? (
      <ReaderCanvasPage
        pdf={pdf as LoadedPdf}
        pageNumber={pageNumber}
        scale={effectiveScale}
        theme={theme}
        label={`Page ${pageNumber}`}
        className={className}
      />
    ) : (
      <ReaderTextPage
        pdf={pdf as LoadedPdf}
        pageNumber={pageNumber}
        theme={theme}
        preferences={preferences}
        label={`Reading page ${pageNumber}`}
        className={className}
      />
    );

  const fitLabel = zoom !== 1
    ? `${Math.round(zoom * 100)}%`
    : preferences.fitMode === 'page' ? 'Page fit' : 'Width fit';

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col pt-[var(--safe-area-top)] pb-[var(--safe-area-bottom)] pl-[var(--safe-area-left)] pr-[var(--safe-area-right)]"
      style={{ background: theme.backdrop, color: theme.ink }}
    >
      <header
        className={`flex-none items-center gap-1.5 border-b px-2 ${chromeVisible ? 'flex h-14' : 'hidden'}`}
        style={{ background: theme.backdrop, borderColor: 'rgba(127, 112, 84, 0.28)' }}
      >
        <h1 className="hidden min-w-0 flex-1 truncate text-sm font-semibold sm:block">{item.title || 'Document'}</h1>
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
          <Search size={14} className="opacity-60" />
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
            className="w-28 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1.5 text-xs outline-none focus:border-[var(--accent)] sm:w-40"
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
          aria-label={`Marks (${marks.length})`}
          title={`Marks (${marks.length})`}
          className={`flex h-11 w-11 flex-none items-center justify-center rounded-lg border sm:w-auto sm:gap-1 sm:px-3 sm:text-xs ${marksOpen ? 'border-[var(--accent)] text-[var(--accent-ink)]' : 'border-[var(--border)] hover:bg-[var(--hover)]'}`}
        >
          <Bookmark size={15} aria-hidden="true" />
          <span className="hidden sm:inline">Marks ({marks.length})</span>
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
          aria-label="Cite"
          title="Cite this page"
          className={`flex h-11 w-11 flex-none items-center justify-center rounded-lg border sm:w-auto sm:gap-1 sm:px-3 sm:text-xs ${citeOpen ? 'border-[var(--accent)] text-[var(--accent-ink)]' : 'border-[var(--border)] hover:bg-[var(--hover)]'}`}
        >
          <Quote size={15} aria-hidden="true" />
          <span className="hidden sm:inline">Cite</span>
        </button>
        <button
          type="button"
          onClick={() => void copyQuote()}
          aria-label="Copy quote"
          title="Copy quote"
          className="flex h-11 w-11 flex-none items-center justify-center rounded-lg border border-[var(--border)] hover:bg-[var(--hover)] sm:w-auto sm:gap-1 sm:px-3 sm:text-xs"
        >
          <Copy size={15} aria-hidden="true" />
          <span className="hidden sm:inline">Copy quote</span>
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
          className="flex h-11 w-11 items-center justify-center rounded-lg opacity-70 hover:bg-[var(--hover)] hover:opacity-100"
        >
          <X size={18} />
        </button>
      </header>

      {searchMessage && (
        <p
          role="status"
          aria-live="polite"
          className="flex-none border-b px-4 py-2 text-xs opacity-75"
          style={{ borderColor: 'rgba(127, 112, 84, 0.28)' }}
        >
          {searchMessage}
        </p>
      )}
      <div className="flex min-h-0 flex-1">
        {citeOpen && (
          <aside className="fixed inset-x-0 bottom-0 z-40 flex max-h-[62dvh] flex-col overflow-y-auto border-t border-[var(--border)] bg-[var(--surface)] p-4 pb-[calc(1rem+var(--safe-area-bottom))] text-[var(--text)] shadow-xl sm:static sm:z-auto sm:w-72 sm:max-h-none sm:border-r sm:border-t-0 sm:bg-transparent sm:p-3 sm:shadow-none">
            <div className="mb-2 flex items-center justify-between sm:hidden">
              <h2 className="text-sm font-semibold">Citation</h2>
              <button type="button" aria-label="Close citations" onClick={() => setCiteOpen(false)} className="grid size-9 place-items-center rounded-lg text-[var(--muted)]">
                <X size={16} />
              </button>
            </div>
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
          <aside className="fixed inset-x-0 bottom-0 z-40 flex max-h-[62dvh] flex-col overflow-y-auto border-t border-[var(--border)] bg-[var(--surface)] p-4 pb-[calc(1rem+var(--safe-area-bottom))] text-[var(--text)] shadow-xl sm:static sm:z-auto sm:w-64 sm:max-h-none sm:border-r sm:border-t-0 sm:bg-transparent sm:p-3 sm:shadow-none">
            <div className="mb-2 flex items-center justify-between sm:hidden">
              <h2 className="text-sm font-semibold">Page marks</h2>
              <button type="button" aria-label="Close marks" onClick={() => setMarksOpen(false)} className="grid size-9 place-items-center rounded-lg text-[var(--muted)]">
                <X size={16} />
              </button>
            </div>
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
                    <button type="button" onClick={() => jumpToPage(mark.page)} className="hover:text-[var(--accent-ink)]">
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
          className="relative flex min-h-0 flex-1 touch-pan-y items-start justify-center overflow-auto overscroll-x-contain p-3"
          style={{ background: theme.backdrop, perspective: '1600px' }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerCancel}
        >
          {status === 'loading' && <p className="mx-auto mt-24 text-sm opacity-70">Rendering…</p>}
          {status === 'error' && <p className="mx-auto mt-24 max-w-sm text-center text-sm text-[var(--danger)]">{error}</p>}
          {status === 'ready' && pdf && (
            <div className="relative shrink-0" style={{ ...surfaceStyle, perspective: '1600px' }}>
              {turn && underlayPage && underlayPage !== page
                ? renderPageSurface(underlayPage, 'absolute inset-0') : null}
              <div
                className="absolute inset-0"
                data-reader-turn={turn ? 'true' : undefined}
                style={{
                  transformStyle: 'preserve-3d',
                  transform: turnStyle?.transform,
                  transformOrigin: turnStyle?.transformOrigin,
                  transition: turnStyle?.transition,
                  filter: turnStyle ? `brightness(${turnStyle.brightness.toFixed(3)})` : undefined,
                  willChange: turn?.dragging ? 'transform' : undefined,
                }}
              >
                {renderPageSurface(page, 'h-full w-full')}
                {turnStyle ? (
                  <span aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ background: turnStyle.fold }} />
                ) : null}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="h-0.5 flex-none" style={{ background: 'rgba(127, 112, 84, 0.28)' }} aria-hidden="true">
        <div
          className="h-full transition-[width] duration-300"
          style={{ width: `${pdf ? Math.min(100, (page / pdf.numPages) * 100) : 0}%`, background: theme.ink }}
        />
      </div>
      <footer
        className={`flex-none items-center justify-between border-t px-2 ${chromeVisible ? 'flex h-14' : 'hidden'}`}
        style={{ background: theme.backdrop, borderColor: 'rgba(127, 112, 84, 0.28)' }}
      >
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            aria-label="Previous page"
            disabled={!pdf || page <= 1}
            onClick={() => goToPage(page - 1, -1)}
            className="flex h-11 w-11 items-center justify-center rounded-lg hover:bg-[var(--hover)] disabled:opacity-40"
          >
            <ChevronLeft size={18} />
          </button>
          <span className="min-w-14 text-center text-xs tabular-nums opacity-70">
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
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            aria-label={preferences.viewMode === 'page' ? 'Switch to reading view' : 'Switch to page view'}
            aria-pressed={preferences.viewMode === 'reading'}
            title={preferences.viewMode === 'page' ? 'Reflow text for reading' : 'Show the original page'}
            onClick={() => updatePreferences({ viewMode: preferences.viewMode === 'page' ? 'reading' : 'page' })}
            className="flex h-11 w-11 items-center justify-center rounded-lg hover:bg-[var(--hover)]"
          >
            <BookOpen size={16} />
          </button>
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
            onClick={() => {
              if (zoom !== 1) {
                setZoom(1);
                return;
              }
              updatePreferences({ fitMode: preferences.fitMode === 'page' ? 'width' : 'page' });
            }}
            aria-label={zoom === 1
              ? `Currently ${preferences.fitMode} fit. Switch fit mode.`
              : 'Reset zoom to fit'}
            title="Tap to switch between full-page and width fit"
            className="min-h-11 min-w-[4.5rem] rounded-lg px-1 text-center text-xs tabular-nums opacity-70 hover:bg-[var(--hover)]"
          >
            {fitLabel}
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
            className="absolute inset-x-3 bottom-3 mx-auto max-w-lg rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 pb-[calc(var(--safe-area-bottom)+16px)] text-[var(--text)] shadow-xl"
          >
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-semibold">Page style</h2>
              <button type="button" aria-label="Close page style" onClick={() => setThemeOpen(false)} className="grid size-10 place-items-center rounded-lg text-[var(--muted)] hover:bg-[var(--hover)]">
                <X size={16} />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="flex rounded-xl border border-[var(--border)] p-1">
                {(['page', 'reading'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={preferences.viewMode === mode}
                    onClick={() => updatePreferences({ viewMode: mode })}
                    className={`flex-1 rounded-lg px-2 py-1.5 text-xs font-medium capitalize ${preferences.viewMode === mode ? 'bg-[var(--accent-soft)] text-[var(--accent-ink)]' : 'text-[var(--muted)]'}`}
                  >
                    {mode === 'page' ? 'Original page' : 'Reading view'}
                  </button>
                ))}
              </div>
              <div className="flex rounded-xl border border-[var(--border)] p-1">
                {READER_TYPEFACE_ORDER.map((face) => (
                  <button
                    key={face}
                    type="button"
                    aria-pressed={preferences.typeface === face}
                    title={READER_TYPEFACES[face].label}
                    onClick={() => updatePreferences({ typeface: face })}
                    className={`flex-1 rounded-lg px-1 py-1.5 text-[11px] font-medium capitalize ${preferences.typeface === face ? 'bg-[var(--accent-soft)] text-[var(--accent-ink)]' : 'text-[var(--muted)]'}`}
                  >
                    {face}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-4 text-xs">
              <label className="block">
                <span className="mb-1 flex items-center justify-between text-[var(--muted)]">
                  <span>Text size</span>
                  <span>{preferences.fontSize}px</span>
                </span>
                <input
                  type="range"
                  min={14}
                  max={30}
                  value={preferences.fontSize}
                  onChange={(event) => updatePreferences({ fontSize: Number(event.target.value) })}
                  className="w-full accent-[var(--accent)]"
                />
              </label>
              <label className="block">
                <span className="mb-1 flex items-center justify-between text-[var(--muted)]">
                  <span>Line space</span>
                  <span>{preferences.lineHeight.toFixed(2)}</span>
                </span>
                <input
                  type="range"
                  min={1.35}
                  max={2.1}
                  step={0.05}
                  value={preferences.lineHeight}
                  onChange={(event) => updatePreferences({ lineHeight: Number(event.target.value) })}
                  className="w-full accent-[var(--accent)]"
                />
              </label>
            </div>

            <div className="mt-4 grid grid-cols-4 gap-2">
              {READER_THEME_ORDER.map((id) => {
                const option = READER_THEMES[id];
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={preferences.themeId === id}
                    title={option.hint}
                    onClick={() => updatePreferences({ themeId: id })}
                    className={`rounded-xl border p-1 text-left transition-colors ${preferences.themeId === id ? 'border-[var(--accent-ink)]' : 'border-[var(--border)] hover:bg-[var(--hover)]'}`}
                  >
                    <span className="relative block h-14 overflow-hidden rounded-lg" style={{ background: option.backdrop }}>
                      <span
                        className="absolute inset-x-2 inset-y-2 block rounded"
                        style={{ background: option.surface, filter: option.filter, boxShadow: option.shadow }}
                      />
                      {option.texture && (
                        <span aria-hidden="true" className="absolute inset-x-2 inset-y-2" style={{ backgroundImage: option.texture, mixBlendMode: 'multiply' }} />
                      )}
                    </span>
                    <span className="mt-1 block truncate text-[11px] font-medium">{option.label}</span>
                  </button>
                );
              })}
            </div>

            <p className="mt-3 text-xs leading-relaxed text-[var(--muted)]">
              Swipe or tap the page edges to turn, even after zooming. A zoomed page pans until its edge, then turns.
              Tap the middle to hide the controls. Scroll, Ancient and text sizing come alive in Reading view.
            </p>
          </section>
        </div>
      )}
    </div>
  );
}
