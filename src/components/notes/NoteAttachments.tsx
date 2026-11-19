import { clsx } from 'clsx';
import { describeRecorderFailure, ensureMicrophoneAccess } from '../../services/microphone';
import { Camera, Mic, Square, X } from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  addAttachment,
  ATTACHMENT_TOO_LARGE,
  MAX_ATTACHMENT_BYTES,
  makeAttachment,
  type Attachment,
} from '../../modules/notes/attachments';
import { IconButton } from './IconButton';

interface NoteAttachmentsProps {
  attachments: Attachment[];
  onChange: (attachments: Attachment[]) => void;
}

const UNSUPPORTED = "Voice notes aren't supported in this browser";

function readDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Could not read that file'));
    reader.onerror = () => reject(reader.error ?? new Error('Could not read that file'));
    reader.readAsDataURL(blob);
  });
}

export function NoteAttachments({ attachments, onChange }: NoteAttachmentsProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const attachmentsRef = useRef(attachments);
  attachmentsRef.current = attachments;
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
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

  const add = (attachment: Attachment) => {
    const result = addAttachment(attachmentsRef.current, attachment);
    setError(result.error);
    if (!result.error) onChange(result.attachments);
  };

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > MAX_ATTACHMENT_BYTES) {
      setError(ATTACHMENT_TOO_LARGE);
      return;
    }
    try {
      add(makeAttachment('image', file.type || 'image/jpeg', await readDataUrl(file)));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not read that photo');
    }
  };

  const startRecording = async () => {
    setError(null);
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
      let recordedBytes = 0;
      let tooLarge = false;
      recorder.ondataavailable = (event) => {
        if (event.data.size <= 0 || tooLarge) return;
        recordedBytes += event.data.size;
        if (recordedBytes > MAX_ATTACHMENT_BYTES) {
          tooLarge = true;
          chunks.length = 0;
          if (recorder.state !== 'inactive') recorder.stop();
          return;
        }
        chunks.push(event.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        if (recorderRef.current === recorder) {
          recorderRef.current = null;
          streamRef.current = null;
        }
        setRecording(false);
        if (tooLarge) {
          setError(ATTACHMENT_TOO_LARGE);
          return;
        }
        const mime = recorder.mimeType || 'audio/webm';
        const blob = new Blob(chunks, { type: mime });
        if (blob.size > MAX_ATTACHMENT_BYTES) {
          setError(ATTACHMENT_TOO_LARGE);
          return;
        }
        void readDataUrl(blob)
          .then((dataUrl) => add(makeAttachment('audio', mime, dataUrl)))
          .catch(() => setError('Could not save that voice note'));
      };
      setSeconds(0);
      recorder.start(1000);
      setRecording(true);
    } catch (cause) {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      recorderRef.current = null;
      setRecording(false);
      setError(describeRecorderFailure(cause));
    }
  };

  const stopRecording = () => {
    recorderRef.current?.stop();
    setRecording(false);
  };

  const remove = (id: string) => {
    setError(null);
    onChange(attachments.filter((attachment) => attachment.id !== id));
  };

  return (
    <div className="flex flex-none flex-col gap-2 border-b border-[var(--og-border)] px-4 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="btn-secondary px-2.5 py-1.5 text-xs"
          onClick={() => fileRef.current?.click()}
        >
          <Camera size={14} /> Add photo
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          capture="environment"
          aria-label="Choose photo"
          className="hidden"
          onChange={(event) => void handleFile(event)}
        />
        {supported ? (
          <button
            type="button"
            className={clsx('btn-secondary px-2.5 py-1.5 text-xs', recording && 'text-[var(--og-danger)]')}
            onClick={recording ? stopRecording : () => void startRecording()}
          >
            {recording ? <Square size={13} /> : <Mic size={14} />}
            {recording ? `Stop · ${seconds}s` : 'Record voice'}
          </button>
        ) : (
          <span className="text-xs text-[var(--og-muted)]">{UNSUPPORTED}</span>
        )}
      </div>

      {error && (
        <p role="alert" className="rounded-[var(--r-sm)] bg-[var(--og-danger-soft,var(--og-surface-2))] px-2.5 py-2 text-xs leading-relaxed text-[var(--og-danger)]">
          {error}
        </p>
      )}

      {attachments.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {attachments.map((attachment) =>
            attachment.kind === 'image' ? (
              <div
                key={attachment.id}
                className="relative h-16 w-16 flex-none overflow-hidden rounded-[var(--r-md)] border border-[var(--og-border)]"
              >
                <img src={attachment.dataUrl} alt="Note attachment" className="h-full w-full object-cover" />
                <button
                  type="button"
                  aria-label="Remove photo"
                  title="Remove photo"
                  onClick={() => remove(attachment.id)}
                  className="absolute right-1 top-1 rounded-full bg-black/60 p-1 text-white"
                >
                  <X size={11} />
                </button>
              </div>
            ) : (
              <div
                key={attachment.id}
                className="flex items-center gap-1.5 rounded-[var(--r-md)] border border-[var(--og-border)] bg-[var(--og-surface-2)] px-2 py-1"
              >
                <audio controls src={attachment.dataUrl} className="h-9 max-w-[220px]" />
                <IconButton
                  label="Remove voice note"
                  icon={<X size={13} />}
                  size="sm"
                  danger
                  onClick={() => remove(attachment.id)}
                />
              </div>
            ),
          )}
        </div>
      )}
    </div>
  );
}
