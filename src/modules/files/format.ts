export function formatSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return 'Size unavailable';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unit = -1;
  do {
    value /= 1024;
    unit += 1;
  } while (value >= 1024 && unit < units.length - 1);
  return `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(value)} ${units[unit]}`;
}

export function formatDate(timestamp: number): string {
  return Number.isFinite(timestamp)
    ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(timestamp)
    : 'Date unavailable';
}

/** Folder the file lives in, for the info sheet (empty when the provider hides it). */
export function folderPath(item: { metadata: Record<string, unknown> }): string {
  const relative = String(item.metadata.relativePath ?? '').trim();
  if (relative) return relative;
  return '';
}
