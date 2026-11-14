import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Minus, Plus, Search, Volume2, VolumeX, X } from 'lucide-react';
import type { OgItem } from '../../types/OgItem';
import { extractPageText, findInPdf, loadPdf, renderPage, type LoadedPdf } from '../../services/pdfDocument';
import {
  buildCitation,
  citationSourceFrom,
  type CitationEntry,
  type CitationStyle,
} from '../../services/citations';
import type { ReadingMark } from './readingMarks';

interface DocumentReaderProps {
  item: OgItem;
  bytes: ArrayBuffer | null;
  initialPage?: number;
  initialMarks?: ReadingMark[];
  initialCitations?: CitationEntry[];
  onClose: (page: number, marks: ReadingMark[], citations: CitationEntry[]) => void;
}

type ReaderStatus = 'loading' | 'ready' | 'error';

export function DocumentReader({
  item,
  bytes,
  initialPage = 1,
  initialMarks = [],
  initialCitations = [],
  onClose,
}: DocumentReaderProps) {
  const [pdf, setPdf] = useState<LoadedPdf | null>(null);
  const [page, setPage] = useState(initialPage);
  const [scale, setScale] = useState(1.4);
  const [status, setStatus] = useState<ReaderStatus>('loading');
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [marks, setMarks] = useState<ReadingMark[]>(initialMarks);
  const [markDraft, setMarkDraft] = useState('');
  const [marksOpen, setMarksOpen] = useState(false);
  const [citations, setCitations] = useState<CitationEntry[]>(initialCitations);
  const [citeOpen, setCiteOpen] = useState(false);
  const [citeStyle, setCiteStyle] = useState<CitationStyle>('abnt');
  const [speaking, setSpeaking] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pageRef = useRef(initialPage);
  const marksRef = useRef(initialMarks);
  const citationsRef = useRef(initialCitations);

  useEffect(() => {
    pageRef.current = page;
  }, [page]);

  useEffect(() => {
    marksRef.current = marks;
  }, [marks]);

  useEffect(() => {
    citationsRef.current = citations;
  }, [citations]);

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
    if (!pdf || status !== 'ready' || !canvasRef.current) return;
    renderPage(pdf, page, canvasRef.current, scale).catch((cause: unknown) => {
      setError(cause instanceof Error ? cause.message : 'The page could not be rendered.');
      setStatus('error');
    });
  }, [pdf, page, scale, status]);

  const close = () => onClose(pageRef.current, marksRef.current, citationsRef.current);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
      if (!pdf) return;
      if (event.key === 'ArrowRight') setPage((current) => Math.min(pdf.numPages, current + 1));
      if (event.key === 'ArrowLeft') setPage((current) => Math.max(1, current - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const search = async () => {
    if (!pdf || !query.trim()) return;
    setStatus('loading');
    const found = await findInPdf(pdf, query).catch(() => undefined);
    if (found) setPage(found);
    setStatus('ready');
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
    <div className="fixed inset-0 z-50 flex flex-col bg-[var(--bg)]">
      <header className="flex h-14 flex-none items-center gap-2 border-b border-[var(--border)] px-3">
        <h1 className="min-w-0 flex-1 truncate text-sm font-semibold">{item.title || 'Document'}</h1>
        <label className="hidden items-center gap-1 sm:flex">
          <Search size={14} className="text-[var(--muted)]" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void search();
            }}
            placeholder="Find in document"
            aria-label="Find in document"
            className="w-44 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1.5 text-xs outline-none focus:border-[var(--accent)]"
          />
        </label>
        <button
          type="button"
          onClick={() => setMarksOpen((open) => !open)}
          aria-pressed={marksOpen}
          className={`min-h-10 rounded-lg border px-3 text-xs ${marksOpen ? 'border-[var(--accent)] text-[var(--accent-ink)]' : 'border-[var(--border)] hover:bg-[var(--hover)]'}`}
        >
          Marks ({marks.length})
        </button>
        <button
          type="button"
          onClick={toggleSpeech}
          aria-label={speaking ? 'Stop read-aloud' : 'Read page aloud'}
          className={`flex h-10 w-10 items-center justify-center rounded-lg border ${
            speaking ? 'border-[var(--accent)] text-[var(--accent-ink)]' : 'border-[var(--border)] hover:bg-[var(--hover)]'
          }`}
        >
          {speaking ? <VolumeX size={15} /> : <Volume2 size={15} />}
        </button>
        <button
          type="button"
          onClick={() => setCiteOpen((open) => !open)}
          aria-pressed={citeOpen}
          className={`min-h-10 rounded-lg border px-3 text-xs ${citeOpen ? 'border-[var(--accent)] text-[var(--accent-ink)]' : 'border-[var(--border)] hover:bg-[var(--hover)]'}`}
        >
          Cite
        </button>
        <button
          type="button"
          onClick={() => void copyQuote()}
          className="min-h-10 rounded-lg border border-[var(--border)] px-3 text-xs hover:bg-[var(--hover)]"
        >
          Copy quote
        </button>
        <button
          type="button"
          onClick={close}
          aria-label="Close reader"
          className="flex h-10 w-10 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--hover)]"
        >
          <X size={18} />
        </button>
      </header>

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
        <div className="flex flex-1 items-center justify-center overflow-auto p-4">
          {status === 'loading' && <p className="text-sm text-[var(--muted)]">Rendering…</p>}
          {status === 'error' && <p className="max-w-sm text-center text-sm text-[var(--danger)]">{error}</p>}
          {status === 'ready' && (
            <canvas ref={canvasRef} className="rounded shadow-[var(--shadow)]" aria-label={`Page ${page}`} />
          )}
        </div>
      </div>

      <footer className="flex h-14 flex-none items-center justify-between border-t border-[var(--border)] px-3">
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="Previous page"
            disabled={!pdf || page <= 1}
            onClick={() => setPage((current) => Math.max(1, current - 1))}
            className="flex h-10 w-10 items-center justify-center rounded-lg hover:bg-[var(--hover)] disabled:opacity-40"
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
            onClick={() => setPage((current) => Math.min(pdf?.numPages ?? 1, current + 1))}
            className="flex h-10 w-10 items-center justify-center rounded-lg hover:bg-[var(--hover)] disabled:opacity-40"
          >
            <ChevronRight size={18} />
          </button>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="Zoom out"
            onClick={() => setScale((current) => Math.max(0.6, current - 0.2))}
            className="flex h-10 w-10 items-center justify-center rounded-lg hover:bg-[var(--hover)]"
          >
            <Minus size={16} />
          </button>
          <span className="min-w-12 text-center text-xs tabular-nums text-[var(--muted)]">{Math.round(scale * 100)}%</span>
          <button
            type="button"
            aria-label="Zoom in"
            onClick={() => setScale((current) => Math.min(3, current + 0.2))}
            className="flex h-10 w-10 items-center justify-center rounded-lg hover:bg-[var(--hover)]"
          >
            <Plus size={16} />
          </button>
        </div>
      </footer>
    </div>
  );
}