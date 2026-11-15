import type { OgItem } from '../types/OgItem';

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${new Intl.NumberFormat(undefined, { maximumFractionDigits: value < 10 && unit > 0 ? 1 : 0 }).format(value)} ${units[unit]}`;
}

/** Hidden items and notes deleted through the editor both count as trash. */
export function isTrashedItem(item: OgItem): boolean {
  return item.flags.hidden || typeof item.metadata.deletedAt === 'number';
}
