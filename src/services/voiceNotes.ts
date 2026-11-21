import type { OgItem } from '../types/OgItem';

const CHAT_FOLDERS = /(?:^|\/)(?:whatsapp|telegram|signal)(?:\/|$)/i;
const PTT_NAME = /PTT[-_\s]?\d/i;

/**
 * Chat apps name recorded voice notes `PTT-<date>-<time>` and keep them in an
 * Audio folder. They are audio files, but they are not music: keep them out of
 * the Songs list so hundreds of voice notes cannot bury the real library.
 */
export function isVoiceNote(item: OgItem): boolean {
  if (item.kind !== 'audio') return false;
  const path = `${item.sourcePath ?? ''} ${String(item.metadata.relativePath ?? '')}`;
  if (PTT_NAME.test(item.title) || PTT_NAME.test(path)) return true;
  return CHAT_FOLDERS.test(path) && /\.(opus|m4a|aac|ogg|amr|mp3)$/i.test(path);
}
