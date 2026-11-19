import { useEffect, useMemo, useState } from 'react';
import { Copy, Download, FileUp, LockKeyhole, Share2, ShieldCheck, X } from 'lucide-react';
import { Sheet } from '../ui/Sheet';
import { useShareStore } from '../../store/useShareStore';
import {
  copyDraft,
  downloadDraft,
  shareBlockReason,
  shareDraft,
  shareDraftFor,
  shareItemFile,
  type ShareResult,
} from '../../services/share';

function resultLabel(result: ShareResult, action: string): string {
  if (result === 'shared') return `${action} complete.`;
  if (result === 'copied') return 'Copied to clipboard.';
  if (result === 'downloaded') return 'Download saved.';
  return 'Nothing was shared. You can still copy the text manually.';
}

export function ShareSheet() {
  const item = useShareStore((state) => state.item);
  const close = useShareStore((state) => state.close);
  const [includeBody, setIncludeBody] = useState(true);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    setIncludeBody(true);
    setStatus(null);
  }, [item?.id]);

  const draft = useMemo(
    () => (item ? shareDraftFor(item, includeBody) : null),
    [item, includeBody],
  );
  const blocked = item ? shareBlockReason(item) : null;

  if (!item || !draft) return null;

  const run = async (task: Promise<ShareResult>, action: string) => {
    setStatus(null);
    const result = await task.catch(() => 'unavailable' as ShareResult);
    setStatus(resultLabel(result, action));
  };

  return (
    <Sheet labelledBy="share-title" onClose={close} size="full">
      <div className="px-4 pb-5 pt-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="share-title" className="text-xl font-semibold tracking-[-0.02em]">Share</h2>
            <p className="mt-1 truncate text-sm text-[var(--muted)]">{item.title}</p>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label="Close share sheet"
            className="grid size-11 shrink-0 place-items-center rounded-full text-[var(--muted)] hover:bg-[var(--hover)]"
          >
            <X size={19} aria-hidden="true" />
          </button>
        </div>

        {blocked ? (
          <div className="mt-5 flex gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] p-4">
            <LockKeyhole size={19} className="mt-0.5 shrink-0 text-[var(--danger)]" aria-hidden="true" />
            <div>
              <p className="font-medium">Kept private</p>
              <p className="mt-1 text-sm leading-relaxed text-[var(--muted)]">{blocked}</p>
            </div>
          </div>
        ) : (
          <>
            <div className="mt-5 rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] p-3">
              <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--muted)]">Recipient sees</p>
              <pre className="max-h-44 overflow-y-auto whitespace-pre-wrap break-words font-sans text-sm leading-relaxed text-[var(--text-2)]">
                {draft.text}
              </pre>
            </div>

            {item.kind === 'note' && (
              <label className="mt-3 flex min-h-12 cursor-pointer items-center gap-3 text-sm">
                <input
                  type="checkbox"
                  checked={includeBody}
                  onChange={(event) => setIncludeBody(event.target.checked)}
                  className="size-5 accent-[var(--accent-ink)]"
                />
                Include the note body
              </label>
            )}

            <p className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-[var(--muted)]">
              <ShieldCheck size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
              No local file paths, device names, vault contents or hidden metadata are included.
            </p>

            <div className="mt-5 grid gap-2">
              <button
                type="button"
                onClick={() => void run(item.kind === 'note' || !item.sourcePath ? shareDraft(draft) : shareItemFile(item, draft), 'Sharing')}
                className="flex min-h-14 items-center justify-center gap-2 rounded-xl bg-[var(--accent-ink)] text-sm font-semibold text-[var(--bg)]"
              >
                <Share2 size={17} aria-hidden="true" /> {item.kind === 'note' ? 'Share with apps' : item.sourcePath ? 'Share file with apps' : 'Share text with apps'}
              </button>
              <button
                type="button"
                onClick={() => void run(copyDraft(draft), 'Copy')}
                className="flex min-h-14 items-center justify-center gap-2 rounded-xl border border-[var(--border)] text-sm font-medium hover:bg-[var(--hover)]"
              >
                <Copy size={17} aria-hidden="true" /> Copy text
              </button>
              {item.kind === 'note' ? (
                <button
                  type="button"
                  onClick={() => void run(Promise.resolve(downloadDraft(draft)), 'Download')}
                  className="flex min-h-14 items-center justify-center gap-2 rounded-xl border border-[var(--border)] text-sm font-medium hover:bg-[var(--hover)]"
                >
                  <Download size={17} aria-hidden="true" /> Save as Markdown
                </button>
              ) : item.sourcePath ? (
                <button
                  type="button"
                  onClick={() => void run(shareItemFile(item, draft), 'Sharing file')}
                  className="flex min-h-14 items-center justify-center gap-2 rounded-xl border border-[var(--border)] text-sm font-medium hover:bg-[var(--hover)]"
                >
                  <FileUp size={17} aria-hidden="true" /> Share the file
                </button>
              ) : null}
            </div>

            {status && (
              <p role="status" className="mt-3 rounded-lg bg-[var(--surface-2)] px-3 py-2 text-center text-xs text-[var(--muted)]">
                {status}
              </p>
            )}
          </>
        )}
      </div>
    </Sheet>
  );
}
