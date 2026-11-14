import type { OgItem } from '../types/OgItem';
import type { IntegrityReport } from './integrity';

export const QUARANTINE_COLLECTION = 'Quarantine';

const RISKY_EXTENSIONS = new Set(['exe', 'bat', 'scr', 'msi', 'apk', 'sh', 'js', 'jar', 'com', 'cmd', 'vbs', 'ps1']);

const DOUBLE_EXTENSION = /\.\w{2,4}\.\w{2,4}$/i;

function extensionOf(item: OgItem): string {
  return /\.([a-z0-9]+)$/i.exec(item.title)?.[1]?.toLowerCase() ?? '';
}

/** Non-destructive classification: reasons only, the caller decides what to move. */
export function quarantineReasons(item: OgItem, report?: IntegrityReport): string[] {
  const reasons: string[] = [];
  const extension = extensionOf(item);

  if (RISKY_EXTENSIONS.has(extension)) reasons.push(`executable-type:${extension}`);
  if (DOUBLE_EXTENSION.test(item.title)) reasons.push('double-extension');
  if (report?.status === 'corrupt') reasons.push('corrupt-file');
  if ((report?.trailingBytes ?? 0) > 64) reasons.push('trailing-data');

  return [...new Set(reasons)];
}

export function moveToQuarantine(item: OgItem): OgItem {
  const collections = item.collections.filter((name) => name !== QUARANTINE_COLLECTION);
  return { ...item, collections: [...collections, QUARANTINE_COLLECTION] };
}

export function restoreFromQuarantine(item: OgItem): OgItem {
  return { ...item, collections: item.collections.filter((name) => name !== QUARANTINE_COLLECTION) };
}