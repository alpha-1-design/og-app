import type { OgItem } from '../../types/OgItem';

/**
 * Identity of a device file across scan sources. MediaStore stores `DCIM/Camera/`
 * (trailing slash) and can replace the title with an embedded tag, so the key uses
 * the folder plus the real file name, normalized.
 */
export function scanKey(item: OgItem): string {
  const rawName = item.metadata.fileName;
  const fileName = typeof rawName === 'string' && rawName ? rawName : item.title;
  const relativePath = String(item.metadata.relativePath ?? '')
    .replace(/\\/g, '/')
    .replace(/^\/+|\/+$/g, '')
    .toLowerCase();
  return `${relativePath}/${fileName.toLowerCase()}`;
}

/**
 * MediaStore rows win because they carry duration, artist and a system-deletable URI;
 * the filesystem walk then adds everything MediaStore never indexed (ebooks, PDFs,
 * archives, app folders). Without this the same file would appear twice.
 */
export function mergeDeviceScans(media: OgItem[], files: OgItem[]): OgItem[] {
  const seen = new Set(media.map(scanKey));
  const merged = [...media];
  for (const item of files) {
    const key = scanKey(item);
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(item);
  }
  return merged;
}
