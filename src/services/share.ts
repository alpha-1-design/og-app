import type { OgItem } from '../types/OgItem';
import { bodyOf } from '../modules/notes/notesUtils';
import { getPlatform } from '../platform/runtime';

export type ShareResult = 'shared' | 'copied' | 'downloaded' | 'unavailable';

export interface ShareDraft {
  title: string;
  text: string;
  filename: string;
}

function safeFilename(title: string): string {
  return (title || 'OG item').replace(/[\\/:*?"<>|]+/g, '-').trim().slice(0, 80) || 'OG item';
}

/** Never put local paths, vault flags or device IDs into shared text. */
export function shareDraftFor(item: OgItem, includeNoteBody = true): ShareDraft {
  if (item.kind === 'note') {
    const body = includeNoteBody ? bodyOf(item) : '';
    return {
      title: item.title,
      text: body ? `${item.title}\n\n${body}` : item.title,
      filename: `${safeFilename(item.title)}.md`,
    };
  }
  return {
    title: item.title,
    text: `${item.title}\n\nShared from OG. The original file stays on this device.`,
    filename: safeFilename(item.title),
  };
}

/** Old helper kept for callers that only need plain text. */
export function shareTextFor(item: OgItem): string {
  return shareDraftFor(item).text;
}

/** Vault contents are never handed to the OS share sheet by accident. */
export function shareBlockReason(item: OgItem): string | null {
  if (item.flags.vault) return 'This item is in your private vault. Move it out of the vault before sharing it.';
  return null;
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the legacy path */
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

export async function shareDraft(draft: ShareDraft): Promise<ShareResult> {
  const shareData: ShareData = { title: draft.title, text: draft.text };
  if (typeof navigator !== 'undefined' && 'share' in navigator) {
    try {
      await navigator.share(shareData);
      return 'shared';
    } catch (error) {
      if ((error as Error).name === 'AbortError') return 'unavailable';
    }
  }
  return copyDraft(draft);
}

export async function copyDraft(draft: ShareDraft): Promise<ShareResult> {
  return (await copyText(draft.text)) ? 'copied' : 'unavailable';
}

export async function shareItem(item: OgItem): Promise<ShareResult> {
  if (shareBlockReason(item)) return 'unavailable';
  return shareDraft(shareDraftFor(item));
}

/** Shares the actual media file when the platform and target app allow it. */
export async function shareItemFile(item: OgItem, draft: ShareDraft): Promise<ShareResult> {
  if (!item.sourcePath) return 'unavailable';
  if (getPlatform().kind === 'capacitor' && item.sourcePath.startsWith('content://')) {
    try {
      const { deviceScanner } = await import('../platform/capacitor/deviceScanner');
      await deviceScanner.shareFile(item.sourcePath, draft.title || draft.filename, item.mime || 'application/octet-stream');
      return 'shared';
    } catch {
      return 'unavailable';
    }
  }
  if (typeof navigator === 'undefined' || !('share' in navigator)) return 'unavailable';
  try {
    const bytes = await getPlatform().filesystem.readUriBytes(item.sourcePath);
    const file = new File([new Uint8Array(bytes)], draft.filename, { type: item.mime || 'application/octet-stream' });
    const payload: ShareData = { title: draft.title, text: draft.text, files: [file] };
    if (navigator.canShare?.(payload)) {
      await navigator.share(payload);
      return 'shared';
    }
  } catch {
    /* fall back to text below */
  }
  return 'unavailable';
}

export function downloadDraft(draft: ShareDraft): ShareResult {
  try {
    const blob = new Blob([draft.text], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = draft.filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return 'downloaded';
  } catch {
    return 'unavailable';
  }
}
