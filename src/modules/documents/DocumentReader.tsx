import { useEffect, useRef, useState } from 'react';
import { useBackClose } from '../../services/backNavigation';
import { BookOpen, Bookmark, ChevronLeft, ChevronRight, Copy, Info, ListTree, Minus, Palette, Plus, Quote, Search, Volume2, VolumeX, X } from 'lucide-react';
import type { OgItem } from '../../types/OgItem';
import { extractPageText, findInPdf, loadPdf, loadPdfOutline, type LoadedPdf, type PdfOutlineEntry } from '../../services/pdfDocument';
import { ReaderCanvasPage, ReaderContinuousView, ReaderTextPage, type ReaderContinuousHandle } from './ReaderPage';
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
import {
  highlightColorValue,
  type HighlightColor,
  type ReadingBookmark,
  type ReadingHighlight,
  type ReadingMark,
} from './readingMarks';
import {
  READER_THEME_ORDER,
  READER_THEMES,
  READER_TYPEFACES,
  READER_TYPEFACE_ORDER,
  loadReaderPreferences,
  saveReaderPreferences,
  type ReaderPreferences,
  type ReaderViewMode,
} from './readerThemes';
import { ReaderVoiceNote } from './ReaderVoiceNote';

interface DocumentReaderProps {
  item: OgItem;
  bytes: ArrayBuffer | null;
  initialPage?: number;
  initialMarks?: ReadingMark[];
  initialCitations?: CitationEntry[];
  initialBookmarks?: ReadingBookmark[];
  initialHighlights?: ReadingHighlight[];
  onProgress?: (
    page: number,
    marks: ReadingMark[],
    citations: CitationEntry[],
    bookmarks: ReadingBookmark[],
    highlights: ReadingHighlight[],
  ) => void;
  onClose: (
    page: number,
    marks: ReadingMark[],
    citations: CitationEntry[],
    bookmarks: ReadingBookmark[],
    highlights: ReadingHighlight[],
  ) => void;
}

type ReaderStatus = 'loading' | 'ready' | 'error';
type NavTab = 'contents' | 'bookmarks' | 'notes';
const HIGHLIGHT_COLORS: HighlightColor[] = ['gold', 'mint', 'rose', 'blue'];
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

interface ReaderDrag {
  startX: number;
  startY: number;
  startScrollLeft: number;
  axis: 'x' | 'y' | null;
  mode: 'turn' | 'pan' | 'selection' | null;
  pointerId: number;
}

interface TextSelection {
  text: string;
  x: number;
  y: number;
}

export function DocumentReader({
  item,
  bytes,
  initialPage = 1,
  initialMarks = [],
  initialCitations = [],
  initialBookmarks = [],
  initialHighlights = [],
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
  const [bookmarks, setBookmarks] = useState<ReadingBookmark[]>(initialBookmarks);
  const [highlights, setHighlights] = useState<ReadingHighlight[]>(initialHighlights);
  const [selection, setSelection] = useState<TextSelection | null>(null);
  const [outline, setOutline] = useState<PdfOutlineEntry[]>([]);
  const [navOpen, setNavOpen] = useState(false);
  const [navTab, setNavTab] = useState<NavTab>('contents');
  const [citations, setCitations] = useState<CitationEntry[]>(initialCitations);
  const [citeOpen, setCiteOpen] = useState(false);
  const [citeStyle, setCiteStyle] = useState<CitationStyle>('abnt');
  const [speaking, setSpeaking] = useState(false);
  const [speechMessage, setSpeechMessage] = useState<string | null>(null);
  const [themeOpen, setThemeOpen] = useState(false);
  const [readerHelpOpen, setReaderHelpOpen] = useState(false);
  const [chromeVisible, setChromeVisible] = useState(true);
  const [turn, setTurn] = useState<ReaderTurn | null>(null);
  const [continuousStart, setContinuousStart] = useState(initialPage);
  const [paceSeconds, setPaceSeconds] = useState(45);
  const [turnCount, setTurnCount] = useState(0);
  const dragRef = useRef<ReaderDrag | null>(null);
  const continuousRef = useRef<ReaderContinuousHandle>(null);
  const turnTimer = useRef<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef(initialPage);
  const previousPageRef = useRef(initialPage);
  const pageTimes = useRef<number[]>([]);
  const sessionStart = useRef(Date.now());
  const marksRef = useRef(initialMarks);
  const bookmarksRef = useRef(initialBookmarks);
  const highlightsRef = useRef(initialHighlights);
  const citationsRef = useRef(initialCitations);
  const onProgressRef = useRef(onProgress);

  const theme = READER_THEMES[preferences.themeId];
  const effectiveScale = Math.min(6, Math.max(0.12, fitScale * zoom));
  const remainingPages = pdf ? Math.max(0, pdf.numPages - page) : 0;
  const timeLeft = remainingPages === 0
    ? 'Finished'
    : (() => {
        const minutes = Math.ceil((remainingPages * paceSeconds) / 60);
        if (minutes < 1) return 'under 1 min left';
        if (minutes >= 60) return `~${Math.floor(minutes / 60)}h ${minutes % 60}m left`;
        return `~${minutes} min left`;
      })();
  const sessionMinutes = Math.max(1, Math.round((Date.now() - sessionStart.current) / 60000));

  const updatePreferences = (patch: Partial<ReaderPreferences>) => {
    setPreferences((current) => {
      const next = { ...current, ...patch };
      saveReaderPreferences(next);
      return next;
    });
  };

  const changeViewMode = (mode: ReaderViewMode) => {
    if (mode === preferences.viewMode) return;
    if (mode === 'continuous') setContinuousStart(pageRef.current);
    setSelection(null);
    updatePreferences({ viewMode: mode });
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
    }, 470);
  };

  const goToPage = (target: number, direction?: 1 | -1) => {
    if (!pdf || dragRef.current?.mode === 'turn') return;
    const clamped = clampPage(target, pdf.numPages);
    if (clamped === pageRef.current) return;
    setSelection(null);
    if (preferences.viewMode === 'continuous') {
      continuousRef.current?.goToPage(clamped, direction ?? (clamped > pageRef.current ? 1 : -1));
      setPage(clamped);
      return;
    }
    settleTurn(clamped, direction ?? (clamped > pageRef.current ? 1 : -1));
  };

  const jumpToPage = (target: number) => {
    if (!pdf) return;
    const clamped = clampPage(target, pdf.numPages);
    clearTurnTimer();
    setTurn(null);
    setSelection(null);
    if (preferences.viewMode === 'continuous') continuousRef.current?.goToPage(clamped);
    setPage(clamped);
  };

  const close = () => onClose(
    pageRef.current,
    marksRef.current,
    citationsRef.current,
    bookmarksRef.current,
    highlightsRef.current,
  );
  useBackClose(close);
  useBackClose(() => setThemeOpen(false), themeOpen);
  useBackClose(() => setCiteOpen(false), citeOpen);
  useBackClose(() => setNavOpen(false), navOpen);

  useEffect(() => {
    pageRef.current = page;
  }, [page]);

  useEffect(() => {
    const previous = previousPageRef.current;
    if (previous === page) return;
    previousPageRef.current = page;
    if (Math.abs(page - previous) > 2) return;
    const times = [...pageTimes.current, Date.now()].slice(-20);
    pageTimes.current = times;
    setTurnCount(times.length);
    if (times.length >= 2) {
      const gaps = times.slice(1).map((time, index) => time - times[index]);
      const average = gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length;
      setPaceSeconds(clamp(average / 1000, 8, 240));
    }
  }, [page]);

  useEffect(() => {
    onProgressRef.current = onProgress;
  }, [onProgress]);

  useEffect(() => {
    marksRef.current = marks;
  }, [marks]);

  useEffect(() => {
    bookmarksRef.current = bookmarks;
  }, [bookmarks]);

  useEffect(() => {
    highlightsRef.current = highlights;
  }, [highlights]);

  useEffect(() => {
    citationsRef.current = citations;
  }, [citations]);

  useEffect(() => {
    if (!pdf) return;
    const timer = window.setTimeout(() => {
      onProgressRef.current?.(
        pageRef.current,
        marksRef.current,
        citationsRef.current,
        bookmarksRef.current,
        highlightsRef.current,
      );
    }, 500);
    return () => window.clearTimeout(timer);
  }, [pdf, page, marks, citations, bookmarks, highlights]);

  useEffect(() => () => {
    clearTurnTimer();
    window.speechSynthesis?.cancel();
    onProgressRef.current?.(
      pageRef.current,
      marksRef.current,
      citationsRef.current,
      bookmarksRef.current,
      highlightsRef.current,
    );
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
        const start = Math.min(Math.max(initialPage, 1), loaded.numPages);
        setPage(start);
        previousPageRef.current = start;
        setContinuousStart(start);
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
    if (!pdf) return;
    let cancelled = false;
    loadPdfOutline(pdf)
      .then((entries) => {
        if (!cancelled) setOutline(entries);
      })
      .catch(() => {
        if (!cancelled) setOutline([]);
      });
    return () => {
      cancelled = true;
    };
  }, [pdf]);

  useEffect(() => {
    const box = containerRef.current;
    if (!box) return undefined;
    const measure = () => setViewportSize({ width: box.clientWidth, height: box.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, [status]);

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
      if (!pdf || turn || preferences.viewMode === 'continuous' || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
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
      setSpeechMessage(null);
      return;
    }
    if (!('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
      setSpeechMessage('Read-aloud is not available on this device. Use the mic to leave a voice note instead.');
      return;
    }
    void extractPageText(pdf, page)
      .then((text) => {
        if (!text.trim()) {
          setSpeechMessage('This page has no selectable text to read. Use the mic to leave a voice note instead.');
          return;
        }
        setSpeechMessage(null);
        const utterance = new SpeechSynthesisUtterance(text.slice(0, 4000));
        utterance.onend = () => setSpeaking(false);
        utterance.onerror = () => {
          setSpeaking(false);
          setSpeechMessage('Read-aloud could not start here. Use the mic to leave a voice note instead.');
        };
        window.speechSynthesis.speak(utterance);
        setSpeaking(true);
      })
      .catch(() => setSpeechMessage('This page could not be read aloud. Use the mic to leave a voice note instead.'));
  };

  const isBookmarked = bookmarks.some((bookmark) => bookmark.page === page);

  const toggleBookmark = () => {
    setBookmarks((current) => current.some((bookmark) => bookmark.page === page)
      ? current.filter((bookmark) => bookmark.page !== page)
      : [...current, { page, createdAt: Date.now() }].sort((a, b) => a.page - b.page));
  };

  const captureSelection = (event: React.PointerEvent<HTMLDivElement>) => {
    if (preferences.viewMode === 'page') return;
    if (!(event.target instanceof HTMLElement) || !event.target.closest('[data-reader-text]')) return;
    const selected = window.getSelection();
    const text = selected?.toString().trim() ?? '';
    if (text.length < 2 || !selected?.rangeCount) {
      setSelection(null);
      return;
    }
    const rect = selected.getRangeAt(0).getBoundingClientRect();
    setSelection({
      text: text.slice(0, 800),
      x: clamp(rect.left + rect.width / 2, 100, Math.max(100, viewportSize.width - 100)),
      y: clamp(rect.top - 8, 80, Math.max(80, viewportSize.height - 120)),
    });
  };

  const saveHighlight = (color: HighlightColor) => {
    if (!selection) return;
    setHighlights((current) => [...current, {
      page: pageRef.current,
      text: selection.text,
      color,
      createdAt: Date.now(),
    }]);
    setSelection(null);
    window.getSelection()?.removeAllRanges();
  };

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!pdf || preferences.viewMode === 'continuous' || navOpen || citeOpen || themeOpen) return;
    const onText = event.target instanceof HTMLElement && Boolean(event.target.closest('[data-reader-text]'));
    dragRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      startScrollLeft: event.currentTarget.scrollLeft,
      axis: null,
      mode: preferences.viewMode !== 'page' && onText ? 'selection' : null,
      pointerId: event.pointerId,
    };
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || !pdf || drag.mode === 'selection') return;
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
    captureSelection(event);
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag || drag.mode === 'selection') return;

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
  const viewLabel = preferences.viewMode === 'page'
    ? 'Switch to reading view'
    : preferences.viewMode === 'reading' ? 'Switch to continuous view' : 'Switch to page view';
  const nextView: ReaderViewMode = preferences.viewMode === 'page'
    ? 'reading' : preferences.viewMode === 'reading' ? 'continuous' : 'page';

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col pt-[var(--safe-area-top)] pb-[var(--safe-area-bottom)] pl-[var(--safe-area-left)] pr-[var(--safe-area-right)]"
      style={{ background: theme.backdrop, color: theme.ink }}
    >
      <header
        className={`flex-none items-center gap-1.5 border-b px-2 ${chromeVisible ? 'flex min-h-14 flex-wrap py-1' : 'hidden'} sm:h-14 sm:flex-nowrap sm:py-0`}
        style={{ background: theme.backdrop, borderColor: 'rgba(127, 112, 84, 0.28)' }}
      >
        <h1 className="hidden min-w-0 flex-1 truncate text-sm font-semibold sm:block">{item.title || 'Document'}</h1>
        <button
          type="button"
          onClick={() => setSearchOpen((open) => !open)}
          aria-label="Find in document"
          aria-pressed={searchOpen}
          className="flex h-10 w-10 flex-none items-center justify-center rounded-lg border border-[var(--border)] hover:bg-[var(--hover)] sm:h-11 sm:w-11 sm:hidden"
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
            className="w-24 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1.5 text-xs outline-none focus:border-[var(--accent)] sm:w-40"
          />
        </label>
        <button
          type="button"
          aria-label="Previous match"
          title="Previous match"
          disabled={!query.trim() || !pdf}
          onClick={() => void search(-1)}
          className="flex h-11 w-10 flex-none items-center justify-center rounded-lg border border-[var(--border)] hover:bg-[var(--hover)] disabled:opacity-40"
        >
          <ChevronLeft size={15} />
        </button>
        <button
          type="button"
          aria-label="Next match"
          title="Next match"
          disabled={!query.trim() || !pdf}
          onClick={() => void search(1)}
          className="flex h-11 w-10 flex-none items-center justify-center rounded-lg border border-[var(--border)] hover:bg-[var(--hover)] disabled:opacity-40"
        >
          <ChevronRight size={15} />
        </button>
        <button
          type="button"
          onClick={() => { setNavTab('notes'); setNavOpen(true); }}
          aria-pressed={navOpen && navTab === 'notes'}
          aria-label={`Marks (${marks.length})`}
          title={`Marks and highlights (${marks.length + highlights.length})`}
          className={`flex h-10 w-10 sm:h-11 flex-none items-center justify-center rounded-lg border sm:w-auto sm:gap-1 sm:px-3 sm:text-xs ${navOpen && navTab === 'notes' ? 'border-[var(--accent)] text-[var(--accent-ink)]' : 'border-[var(--border)] hover:bg-[var(--hover)]'}`}
        >
          <Bookmark size={15} aria-hidden="true" />
          <span className="hidden sm:inline">Marks ({marks.length + highlights.length})</span>
        </button>
        <button
          type="button"
          onClick={toggleSpeech}
          aria-label={speaking ? 'Stop read-aloud' : 'Read page aloud'}
          title={speaking ? 'Stop read-aloud' : 'Read this page aloud'}
          className={`flex h-11 w-11 items-center justify-center rounded-lg border ${
            speaking ? 'border-[var(--accent)] text-[var(--accent-ink)]' : 'border-[var(--border)] hover:bg-[var(--hover)]'
          }`}
        >
          {speaking ? <VolumeX size={15} /> : <Volume2 size={15} />}
        </button>
        <ReaderVoiceNote documentId={item.id} documentTitle={item.title} page={page} />
        <button
          type="button"
          onClick={() => setCiteOpen((open) => !open)}
          aria-pressed={citeOpen}
          aria-label="Cite"
          title="Cite this page"
          className={`flex h-10 w-10 sm:h-11 flex-none items-center justify-center rounded-lg border sm:w-auto sm:gap-1 sm:px-3 sm:text-xs ${citeOpen ? 'border-[var(--accent)] text-[var(--accent-ink)]' : 'border-[var(--border)] hover:bg-[var(--hover)]'}`}
        >
          <Quote size={15} aria-hidden="true" />
          <span className="hidden sm:inline">Cite</span>
        </button>
        <button
          type="button"
          onClick={() => void copyQuote()}
          aria-label="Copy quote"
          title="Copy quote"
          className="flex h-10 w-10 sm:h-11 flex-none items-center justify-center rounded-lg border border-[var(--border)] hover:bg-[var(--hover)] sm:w-auto sm:gap-1 sm:px-3 sm:text-xs"
        >
          <Copy size={15} aria-hidden="true" />
          <span className="hidden sm:inline">Copy quote</span>
        </button>
        <button
          type="button"
          onClick={() => setThemeOpen(true)}
          aria-label="Page style"
          aria-haspopup="dialog"
          className="flex h-10 w-10 sm:h-11 flex-none items-center justify-center rounded-lg border border-[var(--border)] hover:bg-[var(--hover)]"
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

      {speechMessage && (
        <p role="status" aria-live="polite" className="flex-none border-b px-4 py-2 text-xs opacity-80" style={{ borderColor: 'rgba(127, 112, 84, 0.28)' }}>
          {speechMessage}
        </p>
      )}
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

        {navOpen && (
          <aside className="fixed inset-x-0 bottom-0 z-40 flex max-h-[70dvh] flex-col overflow-hidden rounded-t-2xl border-t border-[var(--border)] bg-[var(--surface)] text-[var(--text)] shadow-xl">
            <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
              <h2 className="text-sm font-semibold">Navigate</h2>
              <button type="button" aria-label="Close navigation" onClick={() => setNavOpen(false)} className="grid size-9 place-items-center rounded-lg text-[var(--muted)]">
                <X size={16} />
              </button>
            </div>
            <div className="flex gap-1 border-b border-[var(--border)] px-3 py-2">
              {([
                ['contents', `Contents (${outline.length})`],
                ['bookmarks', `Bookmarks (${bookmarks.length})`],
                ['notes', `Notes (${marks.length + highlights.length})`],
              ] as const).map(([tab, label]) => (
                <button
                  key={tab}
                  type="button"
                  aria-pressed={navTab === tab}
                  onClick={() => setNavTab(tab)}
                  className={`rounded-lg px-3 py-1.5 text-xs ${navTab === tab ? 'bg-[var(--accent-soft)] text-[var(--accent-ink)]' : 'text-[var(--muted)]'}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-3">
              {navTab === 'contents' ? (
                outline.length === 0 ? (
                  <p className="py-8 text-center text-xs text-[var(--muted)]">
                    This document has no embedded contents. Use the page slider, search, or bookmarks instead.
                  </p>
                ) : (
                  <ul className="space-y-1">
                    {outline.map((entry, index) => (
                      <li key={`${entry.title}-${index}`}>
                        <button
                          type="button"
                          onClick={() => { jumpToPage(entry.page); setNavOpen(false); }}
                          className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-[var(--hover)]"
                          style={{ paddingLeft: `${8 + entry.level * 16}px` }}
                        >
                          <span className="min-w-0 flex-1 truncate">{entry.title}</span>
                          <span className="shrink-0 text-[11px] tabular-nums text-[var(--muted)]">{entry.page}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )
              ) : null}
              {navTab === 'bookmarks' ? (
                bookmarks.length === 0 ? (
                  <p className="py-8 text-center text-xs text-[var(--muted)]">
                    Bookmark a page with the ribbon in the footer to return here quickly.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {[...bookmarks].sort((a, b) => a.page - b.page).map((bookmark) => (
                      <li key={bookmark.createdAt} className="flex items-center gap-2 rounded-lg border border-[var(--border)] p-2">
                        <button
                          type="button"
                          onClick={() => { jumpToPage(bookmark.page); setNavOpen(false); }}
                          className="flex min-w-0 flex-1 items-center gap-2 text-left text-sm"
                        >
                          <Bookmark size={14} className="text-[var(--accent)]" />
                          <span>Page {bookmark.page}</span>
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove bookmark on page ${bookmark.page}`}
                          onClick={() => setBookmarks((current) => current.filter((entry) => entry.createdAt !== bookmark.createdAt))}
                          className="text-[var(--muted)] hover:text-[var(--danger)]"
                        >
                          <X size={13} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )
              ) : null}
              {navTab === 'notes' ? (
                <div className="space-y-4">
                  <div className="rounded-lg bg-[var(--surface-2)] p-3 text-xs text-[var(--muted)]">
                    {sessionMinutes} min in this session · {turnCount} pages turned · {paceSeconds}s per page
                  </div>
                  <div className="flex gap-2">
                    <input
                      value={markDraft}
                      onChange={(event) => setMarkDraft(event.target.value)}
                      onKeyDown={(event) => { if (event.key === 'Enter') saveMark(); }}
                      placeholder={`Mark on page ${page}`}
                      aria-label="Mark note"
                      className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1.5 text-xs outline-none focus:border-[var(--accent)]"
                    />
                    <button type="button" onClick={saveMark} disabled={!markDraft.trim()} className="rounded-lg border border-[var(--border)] px-3 text-xs hover:bg-[var(--hover)] disabled:opacity-50">
                      Save
                    </button>
                  </div>
                  {marks.length + highlights.length === 0 ? (
                    <p className="py-6 text-center text-xs text-[var(--muted)]">No notes or highlights yet.</p>
                  ) : (
                    <ul className="space-y-2">
                      {marks.map((mark, index) => (
                        <li key={`mark-${mark.createdAt}-${index}`} className="rounded-lg border border-[var(--border)] p-2">
                          <p className="line-clamp-3 text-xs">{mark.text}</p>
                          <div className="mt-2 flex items-center justify-between text-[11px] text-[var(--muted)]">
                            <button type="button" onClick={() => { jumpToPage(mark.page); setNavOpen(false); }} className="hover:text-[var(--accent-ink)]">
                              Page {mark.page}
                            </button>
                            <button type="button" aria-label="Delete mark" onClick={() => setMarks((current) => current.filter((_, entry) => entry !== index))} className="hover:text-[var(--danger)]">
                              <X size={12} />
                            </button>
                          </div>
                        </li>
                      ))}
                      {highlights.map((highlight, index) => (
                        <li key={`highlight-${highlight.createdAt}-${index}`} className="rounded-lg border border-[var(--border)] p-2">
                          <p className="line-clamp-3 border-l-2 pl-2 text-xs" style={{ borderColor: highlightColorValue(highlight.color) }}>
                            {highlight.text}
                          </p>
                          <div className="mt-2 flex items-center justify-between text-[11px] text-[var(--muted)]">
                            <button type="button" onClick={() => { jumpToPage(highlight.page); setNavOpen(false); }} className="hover:text-[var(--accent-ink)]">
                              Page {highlight.page} · {highlight.color}
                            </button>
                            <button type="button" aria-label="Delete highlight" onClick={() => setHighlights((current) => current.filter((_, entry) => entry !== index))} className="hover:text-[var(--danger)]">
                              <X size={12} />
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ) : null}
            </div>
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
          {status === 'ready' && pdf && preferences.viewMode === 'continuous' ? (
            <ReaderContinuousView
              ref={continuousRef}
              pdf={pdf}
              theme={theme}
              preferences={preferences}
              startPage={continuousStart}
              onPageChange={(next) => {
                if (next !== pageRef.current) setPage(next);
              }}
            />
          ) : null}
          {status === 'ready' && pdf && preferences.viewMode !== 'continuous' && (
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
                  boxShadow: turnStyle?.shadow,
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

      <input
        type="range"
        min={1}
        max={pdf?.numPages ?? 1}
        value={page}
        aria-label="Reading position"
        onChange={(event) => jumpToPage(Number(event.target.value))}
        className="h-1.5 w-full cursor-pointer appearance-none bg-transparent"
        style={{ accentColor: theme.ink }}
      />
      <footer
        className={`flex-none items-center justify-center gap-x-1 gap-y-0.5 border-t px-2 py-1 ${chromeVisible ? 'flex flex-wrap' : 'hidden'} sm:h-14 sm:flex-nowrap sm:justify-between sm:py-0`}
        style={{ background: theme.backdrop, borderColor: 'rgba(127, 112, 84, 0.28)' }}
      >
        <div className="flex items-center justify-center gap-0 sm:gap-0.5">
          <button
            type="button"
            aria-label="Navigate book"
            title="Contents, bookmarks and notes"
            onClick={() => { setNavTab('contents'); setNavOpen(true); }}
            className="flex h-10 w-10 items-center justify-center rounded-lg hover:bg-[var(--hover)] sm:h-11 sm:w-11"
          >
            <ListTree size={17} />
          </button>
          <button
            type="button"
            aria-label="Previous page"
            disabled={!pdf || page <= 1}
            onClick={() => goToPage(page - 1, -1)}
            className="flex h-10 w-10 items-center justify-center rounded-lg hover:bg-[var(--hover)] disabled:opacity-40 sm:h-11 sm:w-11"
          >
            <ChevronLeft size={18} />
          </button>
          <div className="min-w-[4rem] text-center sm:min-w-[5.5rem]">
            <p className="text-xs tabular-nums opacity-80">{pdf ? `${page} / ${pdf.numPages}` : '—'}</p>
            <p className="text-[10px] tabular-nums opacity-55">{timeLeft}</p>
          </div>
          <button
            type="button"
            aria-label="Next page"
            disabled={!pdf || page >= pdf.numPages}
            onClick={() => goToPage(page + 1, 1)}
            className="flex h-10 w-10 items-center justify-center rounded-lg hover:bg-[var(--hover)] disabled:opacity-40 sm:h-11 sm:w-11"
          >
            <ChevronRight size={18} />
          </button>
        </div>
        <div className="flex items-center justify-center gap-0 sm:gap-0.5">
          <button
            type="button"
            aria-label={isBookmarked ? 'Remove bookmark on this page' : 'Bookmark this page'}
            aria-pressed={isBookmarked}
            onClick={toggleBookmark}
            className={`flex h-10 w-10 items-center justify-center rounded-lg hover:bg-[var(--hover)] sm:h-11 sm:w-11 ${isBookmarked ? 'text-[var(--accent-ink)]' : ''}`}
          >
            <Bookmark size={16} fill={isBookmarked ? 'currentColor' : 'none'} />
          </button>
          <button
            type="button"
            aria-label={viewLabel}
            aria-pressed={preferences.viewMode !== 'page'}
            title="Cycle original page, reading view and continuous reading"
            onClick={() => changeViewMode(nextView)}
            className="flex h-10 w-10 items-center justify-center rounded-lg hover:bg-[var(--hover)] sm:h-11 sm:w-11"
          >
            <BookOpen size={16} />
          </button>
          <button
            type="button"
            aria-label="Zoom out"
            onClick={() => setZoom((current) => Math.max(0.5, Number((current - 0.25).toFixed(2))))}
            className="flex h-10 w-10 items-center justify-center rounded-lg hover:bg-[var(--hover)] sm:h-11 sm:w-11"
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
            className="min-h-10 min-w-12 rounded-lg px-1 text-center text-[11px] tabular-nums opacity-70 hover:bg-[var(--hover)] sm:min-h-11 sm:min-w-16 sm:text-xs"
          >
            {fitLabel}
          </button>
          <button
            type="button"
            aria-label="Zoom in"
            onClick={() => setZoom((current) => Math.min(4, Number((current + 0.25).toFixed(2))))}
            className="flex h-10 w-10 items-center justify-center rounded-lg hover:bg-[var(--hover)] sm:h-11 sm:w-11"
          >
            <Plus size={16} />
          </button>
        </div>
      </footer>

      {selection && preferences.viewMode !== 'page' && (
        <div
          role="toolbar"
          aria-label="Highlight selection"
          className="fixed z-[55] flex -translate-x-1/2 -translate-y-full items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] p-1.5 shadow-xl"
          style={{ left: selection.x, top: selection.y }}
        >
          {HIGHLIGHT_COLORS.map((color) => (
            <button
              key={color}
              type="button"
              aria-label={`Highlight in ${color}`}
              title={`Highlight in ${color}`}
              onClick={() => saveHighlight(color)}
              className="size-7 rounded-full border border-black/10"
              style={{ background: highlightColorValue(color) }}
            />
          ))}
          <button
            type="button"
            aria-label="Dismiss selection"
            onClick={() => { setSelection(null); window.getSelection()?.removeAllRanges(); }}
            className="grid size-7 place-items-center rounded-full text-[var(--muted)] hover:bg-[var(--hover)]"
          >
            <X size={13} />
          </button>
        </div>
      )}

      {themeOpen && (
        <div className="fixed inset-0 z-[60] bg-[var(--scrim)]" role="presentation" onClick={() => setThemeOpen(false)}>
          <section
            role="dialog"
            aria-modal="true"
            aria-label="Page style"
            onClick={(event) => event.stopPropagation()}
            className="absolute inset-x-3 bottom-[calc(var(--safe-area-bottom)+12px)] mx-auto max-w-lg rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 pb-4 text-[var(--text)] shadow-xl"
          >
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-semibold">Page style</h2>
              <button type="button" aria-label="Close page style" onClick={() => setThemeOpen(false)} className="grid size-10 place-items-center rounded-lg text-[var(--muted)] hover:bg-[var(--hover)]">
                <X size={16} />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="flex rounded-xl border border-[var(--border)] p-1">
                {([
                  ['page', 'Original'],
                  ['reading', 'Reading'],
                  ['continuous', 'Stream'],
                ] as const).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={preferences.viewMode === mode}
                    onClick={() => changeViewMode(mode)}
                    className={`min-h-9 flex-1 rounded-lg px-1 py-2 text-xs font-medium ${preferences.viewMode === mode ? 'bg-[var(--accent-soft)] text-[var(--accent-ink)]' : 'text-[var(--muted)]'}`}
                  >
                    {label}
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
                    className={`min-h-9 flex-1 rounded-lg px-1 py-2 text-xs font-medium capitalize ${preferences.typeface === face ? 'bg-[var(--accent-soft)] text-[var(--accent-ink)]' : 'text-[var(--muted)]'}`}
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

            <div className="mt-3">
              <button
                type="button"
                onClick={() => setReaderHelpOpen((open) => !open)}
                aria-expanded={readerHelpOpen}
                aria-controls="reader-help-text"
                className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[var(--border)] px-3 text-xs font-medium text-[var(--muted)] hover:bg-[var(--hover)]"
              >
                <Info size={14} aria-hidden="true" /> How reading works
              </button>
              {readerHelpOpen && (
                <p id="reader-help-text" className="mt-2 rounded-lg bg-[var(--surface-2)] p-3 text-xs leading-relaxed text-[var(--muted)]">
                  Swipe or tap page edges to turn, even after zooming. Reading reflows one page; Stream scrolls continuously. Select text to highlight it in four colours.
                </p>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
