import { useState } from 'react';
import { Scissors, X } from 'lucide-react';
import type { OgItem } from '../../types/OgItem';
import { formatMediaTime, mediaDuration } from '../media/metadata';
import { deviceScanner } from '../../platform/capacitor/deviceScanner';
import { useBackClose } from '../../services/backNavigation';
import { useLibraryStore } from '../../store/useLibraryStore';

interface VideoTrimSheetProps {
  item: OgItem;
  onClose: () => void;
  onSaved?: (item: OgItem) => void;
}

const MIN_CLIP_SECONDS = 1;

/**
 * Cuts a clip out of a device video. The native side remuxes the samples, so
 * nothing is re-encoded and the copy keeps the original quality. The cut lands
 * on the nearest keyframe at or after the chosen start, which the sheet says
 * plainly instead of pretending to be frame-exact.
 */
export function VideoTrimSheet({ item, onClose, onSaved }: VideoTrimSheetProps) {
  useBackClose(onClose, true);
  const total = Math.max(0, Math.floor(mediaDuration(item) ?? 0));
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(total || 0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedName, setSavedName] = useState<string | null>(null);
  const length = Math.max(0, end - start);
  const canSave = Boolean(item.sourcePath) && total > MIN_CLIP_SECONDS && length >= MIN_CLIP_SECONDS && !saving;

  const save = async () => {
    if (!item.sourcePath) return;
    setSaving(true);
    setError(null);
    try {
      const base = (item.title || 'video').replace(/\.[^.]+$/, '').slice(0, 40) || 'video';
      const saved = await deviceScanner.trimVideo(
        item.sourcePath,
        Math.round(start * 1000),
        Math.round(end * 1000),
        `OG_${base}_trim_${Date.now()}.mp4`,
      );
      const now = Date.now();
      const trimmed: OgItem = {
        id: saved.id,
        kind: 'video',
        title: saved.name,
        mime: 'video/mp4',
        size: saved.size,
        blobKey: null,
        sourcePath: saved.uri,
        sourceDevice: item.sourceDevice || 'device',
        createdAt: now,
        modifiedAt: now,
        tags: [...item.tags],
        collections: [],
        flags: { pinned: false, hidden: false, vault: false },
        metadata: {
          duration: Math.max(1, Math.round(saved.durationMs / 1000)),
          relativePath: 'Movies/OG',
          volume: 'external_primary',
          trimmedFrom: item.id,
          description: typeof item.metadata.description === 'string' ? item.metadata.description : undefined,
        },
      };
      await useLibraryStore.getState().upsertItem(trimmed);
      setSavedName(saved.name);
      onSaved?.(trimmed);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The video could not be trimmed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] bg-[var(--scrim)]" role="presentation" onClick={onClose}>
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="trim-title"
        onClick={(event) => event.stopPropagation()}
        className="absolute inset-x-3 bottom-3 mx-auto max-w-lg rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 pb-[calc(var(--safe-area-bottom)+20px)] shadow-xl"
      >
        <div className="mb-1 flex items-center justify-between gap-3">
          <h2 id="trim-title" className="flex items-center gap-2 text-base font-semibold">
            <Scissors aria-hidden size={17} className="text-[var(--accent-movies)]" /> Trim clip
          </h2>
          <button type="button" aria-label="Close trimmer" onClick={onClose} className="grid size-10 place-items-center rounded-lg text-[var(--muted)] hover:bg-[var(--hover)]">
            <X size={17} aria-hidden="true" />
          </button>
        </div>
        <p className="mb-4 truncate text-xs text-[var(--muted)]">{item.title}</p>

        {total <= MIN_CLIP_SECONDS ? (
          <p className="text-sm text-[var(--muted)]">This video’s length isn’t known yet, so there is nothing to trim.</p>
        ) : (
          <>
            <div className="mb-4 flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm">
              <span className="tabular-nums">{formatMediaTime(start)}</span>
              <span className="text-xs text-[var(--muted)]">{formatMediaTime(length)} selected</span>
              <span className="tabular-nums">{formatMediaTime(end)}</span>
            </div>

            <label className="block text-xs font-medium text-[var(--muted)]">
              Start
              <input
                type="range"
                min={0}
                max={Math.max(0, total - MIN_CLIP_SECONDS)}
                step={1}
                value={start}
                onChange={(event) => {
                  const next = Number(event.target.value);
                  setStart(next);
                  if (end - next < MIN_CLIP_SECONDS) setEnd(Math.min(total, next + MIN_CLIP_SECONDS));
                }}
                className="mt-2 min-h-11 w-full accent-[var(--accent-movies)]"
              />
            </label>
            <label className="mt-2 block text-xs font-medium text-[var(--muted)]">
              End
              <input
                type="range"
                min={MIN_CLIP_SECONDS}
                max={total}
                step={1}
                value={end}
                onChange={(event) => {
                  const next = Number(event.target.value);
                  setEnd(next);
                  if (next - start < MIN_CLIP_SECONDS) setStart(Math.max(0, next - MIN_CLIP_SECONDS));
                }}
                className="mt-2 min-h-11 w-full accent-[var(--accent-movies)]"
              />
            </label>

            <p className="mt-3 text-xs text-[var(--muted)]">
              Saves a copy to Movies/OG. The cut starts on the nearest keyframe at or after your start, and the original stays untouched.
            </p>
          </>
        )}

        {error && <p role="alert" className="mt-3 text-sm text-[var(--danger)]">{error}</p>}
        {savedName && <p role="status" className="mt-3 text-sm text-[var(--muted)]">Saved {savedName}.</p>}

        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="min-h-11 rounded-lg border border-[var(--border)] px-4 text-sm">
            {savedName ? 'Done' : 'Cancel'}
          </button>
          <button
            type="button"
            disabled={!canSave}
            onClick={() => void save()}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[var(--accent-ink)] px-4 text-sm font-semibold text-[var(--bg)] disabled:opacity-50"
          >
            <Scissors aria-hidden size={15} /> {saving ? 'Trimming…' : 'Save clip'}
          </button>
        </div>
      </section>
    </div>
  );
}
