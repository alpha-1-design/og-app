export interface ListingEntry {
  path: string;
  isDir: boolean;
  accessible: boolean;
}

export interface HiddenScan {
  hidden: { path: string; reason: 'dotfile' | 'no-media-dir' }[];
  inaccessible: string[];
}

const DOTFILE = /(^|\/)\.[^/]+/;

export function planHiddenScan(entries: ListingEntry[]): HiddenScan {
  const hidden: HiddenScan['hidden'] = [];
  const inaccessible: string[] = [];

  for (const entry of entries) {
    if (!entry.accessible) {
      inaccessible.push(entry.path);
    } else if (entry.path.endsWith('.nomedia')) {
      hidden.push({ path: entry.path.slice(0, -'.nomedia'.length), reason: 'no-media-dir' });
    } else if (DOTFILE.test(entry.path)) {
      hidden.push({ path: entry.path, reason: 'dotfile' });
    }
  }

  return { hidden, inaccessible };
}
