import { uid } from './notesUtils';

export type AttachmentKind = 'image' | 'audio';

export interface Attachment {
  id: string;
  kind: AttachmentKind;
  mime: string;
  dataUrl: string;
  createdAt: number;
}

export const MAX_ATTACHMENTS = 12;
export const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024;
/** @deprecated Use MAX_ATTACHMENT_BYTES; retained for compatibility with callers that used the old encoded-size limit. */
export const MAX_ATTACHMENT_CHARS = 2_000_000;

export const ATTACHMENT_TOO_LARGE =
  'That attachment is too large — each attachment is limited to 2 MiB.';
export const ATTACHMENT_LIMIT_REACHED =
  'A note can hold up to 12 attachments. Remove one to add another.';

export interface AttachmentResult {
  attachments: Attachment[];
  error: string | null;
}

function isAttachment(value: unknown): value is Attachment {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.id === 'string' &&
    (candidate.kind === 'image' || candidate.kind === 'audio') &&
    typeof candidate.mime === 'string' &&
    typeof candidate.dataUrl === 'string' &&
    typeof candidate.createdAt === 'number'
  );
}

export function normalizeAttachments(value: unknown): Attachment[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isAttachment).slice(0, MAX_ATTACHMENTS);
}

export function makeAttachment(
  kind: AttachmentKind,
  mime: string,
  dataUrl: string,
  now = Date.now(),
): Attachment {
  return { id: uid(), kind, mime, dataUrl, createdAt: now };
}

export function attachmentDataBytes(dataUrl: string): number {
  const comma = dataUrl.indexOf(',');
  if (comma < 0) return new TextEncoder().encode(dataUrl).byteLength;
  const header = dataUrl.slice(0, comma);
  const payload = dataUrl.slice(comma + 1);
  if (/;base64$/i.test(header)) {
    const normalized = payload.replace(/\s/g, '');
    const padding = normalized.endsWith('==') ? 2 : normalized.endsWith('=') ? 1 : 0;
    return Math.max(0, Math.floor((normalized.length * 3) / 4) - padding);
  }
  try {
    return new TextEncoder().encode(decodeURIComponent(payload)).byteLength;
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

export function addAttachment(current: Attachment[], next: Attachment): AttachmentResult {
  if (attachmentDataBytes(next.dataUrl) > MAX_ATTACHMENT_BYTES) {
    return { attachments: current, error: ATTACHMENT_TOO_LARGE };
  }
  if (current.length >= MAX_ATTACHMENTS) {
    return { attachments: current, error: ATTACHMENT_LIMIT_REACHED };
  }
  return { attachments: [...current, next], error: null };
}
