import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, LoaderCircle, Rows3, X } from 'lucide-react';
import { clsx } from 'clsx';
import type { OgItem } from '../../types/OgItem';
import { useBackClose } from '../../services/backNavigation';
import { loadEpub, type ParsedEpub } from '../../services/epub';

type Status = 'loading' | 'ready' | 'error';

/**
 * EPUB used to fall through to "open with another app", which fails on phones
 * that have no reader installed. This renders the book's chapters in-app.
 */
export function EpubReader({
  item,
  initialChapter = 1,
  onClose,
}: {
  item: OgItem;
  initialChapter?: number;
  onClose: (chapter: number) => void;
}) {
  const [status, setStatus] = useState<Status>('loading');
  const [book, setBook] = useState<ParsedEpub | null>(null);
  const [error, setError] = useState('');
  const [chapterIndex, setChapterIndex] = useState(() => Math.max(0, initialChapter - 1));
  const [showChapters, setShowChapters] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const close = useCallback(() => onClose(chapterIndex + 1), [chapterIndex, onClose]);
  useBackClose(close, true);

  useEffect(() => {
    let cancelled = false;
    if (!item.sourcePath) {
      setStatus('error');
      setError('This book has no readable location.');
      return;
    }
    setStatus('loading');
    setError('');
    loadEpub(item.sourcePath)
      .then((parsed) => {
        if (cancelled) return;
        setBook(parsed);
        setChapterIndex((current) => Math.min(current, parsed.chapters.length - 1));
        setStatus('ready');
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        setError(cause instanceof Error ? cause.message : 'This book could not be read.');
        setStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [item.id, item.sourcePath]);

  const chapter = book?.chapters[chapterIndex];
  const paragraphs = chapter ? chapter.text.split(/\n{2,}/).filter(Boolean) : [];

  const goTo = (next: number) => {
    if (!book) return;
    const clamped = Math.max(0, Math.min(book.chapters.length - 1, next));
    setChapterIndex(clamped);
    setShowChapters(false);
    scrollRef.current?.scrollTo({ top: 0 });
  };

  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-[var(--bg)] pt-[var(--safe-area-top)] pl-[var(--safe-area-left)] pr-[var(--safe-area-right)]">
      <header className="flex flex-none items-center gap-2 border-b border-[var(--border)] bg-[var(--surface)] px-3 py-2">
        <button
          type="button"
          aria-label="Close book"
          onClick={close}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--hover)]"
        >
          <X aria-hidden="true" size={20} />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-sm font-semibold">{book?.title || item.title}</h1>
          {book?.author ? <p className="truncate text-xs text-[var(--muted)]">{book.author}</p> : null}
        </div>
        {book ? (
          <button
            type="button"
            aria-label="Chapters"
            onClick={() => setShowChapters(true)}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--hover)]"
          >
            <Rows3 aria-hidden="true" size={19} />
          </button>
        ) : null}
      </header>

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
        {status === 'loading' ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center text-sm text-[var(--muted)]">
            <LoaderCircle aria-hidden="true" size={22} className="animate-spin" />
            <p>Opening “{item.title}”…</p>
          </div>
        ) : status === 'error' ? (
          <div className="mx-auto max-w-md px-6 py-10 text-center">
            <h2 className="text-base font-semibold">This book could not be opened</h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">{error}</p>
            <button
              type="button"
              onClick={close}
              className="mt-5 min-h-11 rounded-lg border border-[var(--border)] px-4 text-sm font-medium hover:bg-[var(--hover)]"
            >
              Close
            </button>
          </div>
        ) : chapter ? (
          <article className="mx-auto max-w-[42rem] px-5 py-7 font-serif text-[var(--text)]">
            <h2 className="mb-1 text-xl font-semibold leading-snug">{chapter.title}</h2>
            <p className="mb-5 text-xs text-[var(--muted)]">
              Chapter {chapterIndex + 1} of {book?.chapters.length}
            </p>
            {paragraphs.map((paragraph, index) => (
              <p key={index} className="mb-4 text-[1.0625rem] leading-8">
                {paragraph}
              </p>
            ))}
            {book?.truncated ? (
              <p className="mt-6 rounded-lg border border-[var(--border)] p-3 text-xs text-[var(--muted)]">
                This book is large. Later chapters may be missing from this in-app view.
              </p>
            ) : null}
          </article>
        ) : null}
      </div>

      <footer className="flex flex-none items-center justify-between gap-2 border-t border-[var(--border)] bg-[var(--surface)] px-3 py-2 pb-[calc(0.5rem+var(--safe-area-bottom))]">
        <button
          type="button"
          disabled={chapterIndex <= 0}
          onClick={() => goTo(chapterIndex - 1)}
          className="flex min-h-11 items-center gap-1 rounded-lg px-3 text-sm font-medium disabled:opacity-40"
        >
          <ChevronLeft aria-hidden="true" size={18} />
          Previous
        </button>
        <span className="text-xs text-[var(--muted)]">
          {book ? `${chapterIndex + 1} / ${book.chapters.length}` : ''}
        </span>
        <button
          type="button"
          disabled={!book || chapterIndex >= book.chapters.length - 1}
          onClick={() => goTo(chapterIndex + 1)}
          className="flex min-h-11 items-center gap-1 rounded-lg px-3 text-sm font-medium disabled:opacity-40"
        >
          Next
          <ChevronRight aria-hidden="true" size={18} />
        </button>
      </footer>

      {showChapters && book ? (
        <div className="fixed inset-0 z-[80] bg-[var(--scrim)]" role="presentation" onClick={() => setShowChapters(false)}>
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="epub-chapters-title"
            className="absolute inset-x-4 bottom-[calc(var(--safe-area-bottom)+16px)] mx-auto flex max-h-[70vh] max-w-lg flex-col rounded-2xl border border-[var(--border)] bg-[var(--surface)] pb-[var(--safe-area-bottom)] shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-3">
              <h2 id="epub-chapters-title" className="text-sm font-semibold">
                Chapters
              </h2>
              <button
                type="button"
                aria-label="Close chapter list"
                onClick={() => setShowChapters(false)}
                className="flex h-11 w-11 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--hover)]"
              >
                <X aria-hidden="true" size={18} />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto py-1">
              {book.chapters.map((entry, index) => (
                <button
                  key={`${index}-${entry.title}`}
                  type="button"
                  onClick={() => goTo(index)}
                  className={clsx(
                    'flex min-h-12 w-full items-center gap-3 px-4 text-left text-sm',
                    index === chapterIndex ? 'font-semibold text-[var(--accent)]' : 'hover:bg-[var(--hover)]',
                  )}
                >
                  <span className="w-8 shrink-0 text-right text-xs text-[var(--muted)]">{index + 1}</span>
                  <span className="min-w-0 flex-1 truncate">{entry.title}</span>
                </button>
              ))}
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}
