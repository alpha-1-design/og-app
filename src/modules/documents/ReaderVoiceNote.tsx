import { Check, Mic, Square, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Sheet } from '../../components/ui/Sheet';
import { describeRecorderFailure, ensureMicrophoneAccess } from '../../services/microphone';
import { navigateToItem } from '../../services/viewTransition';
import { makeAttachment, MAX_ATTACHMENT_BYTES } from '../notes/attachments';
import { makeNote } from '../notes/notesUtils';
import { useLibraryStore } from '../../store/useLibraryStore';

interface ReaderVoiceNoteProps {
  documentId: string;
  documentTitle: string;
  page: number;
}

const UNSUPPORTED = "Voice notes aren't supported on this device";

function readDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Could not read the recording'));
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the recording'));
    reader.readAsDataURL(blob);
  });
}

/** Records a voice note for the current reader page and files it under Notes. */
export function ReaderVoiceNote({ documentId, documentTitle, page }: ReaderVoiceNoteProps) {
  const [open, setOpen] = useState(false);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const supported = typeof MediaRecorder !== 'undefined';

  useEffect(() => {
    if (!recording) return;
    const timer = setInterval(() => setSeconds((value) => value + 1), 1000);
    return () => clearInterval(timer);
  }, [recording]);

  useEffect(
    () => () => {
      const recorder = recorderRef.current;
      if (recorder && recorder.state !== 'inactive') {
        recorder.onstop = null;
        recorder.stop();
      }
      streamRef.current?.getTracks().forEach((track) => track.stop());
    },
    [],
  );

  const releaseStream = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  };

  const saveRecording = async (blob: Blob, mime: string) => {
    if (blob.size === 0) {
      setError('Nothing was recorded. Try again.');
      return;
    }
    if (blob.size > MAX_ATTACHMENT_BYTES) {
      setError('That voice note is too long. Try a shorter recording.');
      return;
    }
    setBusy(true);
    try {
      const dataUrl = await readDataUrl(blob);
      const attachment = makeAttachment('audio', mime, dataUrl);
      const note = {
        ...makeNote({
          title: `Voice note · ${documentTitle} p.${page}`,
          body: `Voice note recorded on page ${page} of ${documentTitle}.`,
          metadata: {
            attachments: [attachment],
            sourceDocumentId: documentId,
            sourceDocumentTitle: documentTitle,
            sourcePage: page,
          },
        }),
        size: blob.size,
      };
      await useLibraryStore.getState().upsertItem(note);
      setSavedId(note.id);
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The voice note could not be saved.');
    } finally {
      setBusy(false);
    }
  };

  const startRecording = async () => {
    setError(null);
    setSavedId(null);
    const access = await ensureMicrophoneAccess();
    if (!access.ok) {
      setError(access.message ?? UNSUPPORTED);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const preferred = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];
      const mimeType = preferred.find((type) => MediaRecorder.isTypeSupported?.(type));
      const recorder = new MediaRecorder(stream, {
        ...(mimeType ? { mimeType } : {}),
        audioBitsPerSecond: 32000,
      });
      recorderRef.current = recorder;
      const chunks: Blob[] = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      };
      recorder.onstop = () => {
        if (recorderRef.current === recorder) recorderRef.current = null;
        releaseStream();
        setRecording(false);
        void saveRecording(new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }), recorder.mimeType || 'audio/webm');
      };
      setSeconds(0);
      recorder.start(1000);
      setRecording(true);
    } catch (cause) {
      releaseStream();
      recorderRef.current = null;
      setRecording(false);
      setError(describeRecorderFailure(cause));
    }
  };

  const stopRecording = () => recorderRef.current?.stop();
  const closeSheet = () => {
    if (recording) stopRecording();
    setOpen(false);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError(null);
          setSavedId(null);
          setSeconds(0);
          setOpen(true);
        }}
        aria-label="Record voice note"
        title="Record a voice note for this page"
        className="flex size-11 w-11 flex-none items-center justify-center rounded-lg border border-[var(--border)] hover:bg-[var(--hover)]"
      >
        <Mic size={15} aria-hidden="true" />
      </button>
      {open && (
        <Sheet labelledBy="reader-voice-note-title" size="compact" onClose={closeSheet}>
          <div className="px-5 pb-5 pt-2">
            <div className="flex items-center justify-between gap-3">
              <h2 id="reader-voice-note-title" className="text-base font-semibold">Voice note</h2>
              <button
                type="button"
                onClick={closeSheet}
                aria-label="Close voice note"
                className="grid size-11 place-items-center rounded-lg text-[var(--muted)] hover:bg-[var(--hover)]"
              >
                <X size={17} aria-hidden="true" />
              </button>
            </div>
            <p className="mt-1 text-sm text-[var(--muted)]">
              Recorded notes are saved in Notes and linked to page {page}.
            </p>
            {error && <p role="alert" className="mt-3 rounded-lg bg-[var(--danger-soft)] px-3 py-2 text-sm text-[var(--danger)]">{error}</p>}
            {savedId ? (
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const id = savedId;
                    setOpen(false);
                    navigateToItem('notes', id);
                  }}
                  className="og-glass-btn inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold text-[var(--bg)]"
                >
                  <Check size={16} aria-hidden="true" /> Open in Notes
                </button>
                <button
                  type="button"
                  onClick={closeSheet}
                  className="min-h-12 rounded-xl border border-[var(--border)] px-4 text-sm"
                >
                  Done
                </button>
              </div>
            ) : !supported ? (
              <p role="status" className="mt-4 text-sm text-[var(--muted)]">{UNSUPPORTED}</p>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={recording ? stopRecording : () => void startRecording()}
                className={`mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold disabled:opacity-60 ${
                  recording ? 'bg-[var(--danger)] text-white' : 'bg-[var(--accent-ink)] text-[var(--bg)]'
                }`}
              >
                {recording ? <Square size={15} fill="currentColor" aria-hidden="true" /> : <Mic size={16} aria-hidden="true" />}
                {busy ? 'Saving…' : recording ? `Stop · ${seconds}s` : 'Record voice note'}
              </button>
            )}
          </div>
        </Sheet>
      )}
    </>
  );
}
