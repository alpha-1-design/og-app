import { describe, expect, it } from 'vitest';
import { planHiddenScan } from '../discovery/hidden';

describe('planHiddenScan', () => {
  it('flags dotfiles and .nomedia directories', () => {
    const scan = planHiddenScan([
      { path: '/storage/.config/app.db', isDir: false, accessible: true },
      { path: '/storage/Pictures/.nomedia', isDir: false, accessible: true },
      { path: '/storage/Pictures/holiday.jpg', isDir: false, accessible: true },
    ]);
    expect(scan.hidden).toEqual([
      { path: '/storage/.config/app.db', reason: 'dotfile' },
      { path: '/storage/Pictures/', reason: 'no-media-dir' },
    ]);
  });

  it('reports inaccessible locations honestly instead of guessing', () => {
    const scan = planHiddenScan([
      { path: '/storage/Android/data', isDir: true, accessible: false },
      { path: '/storage/Pictures/holiday.jpg', isDir: false, accessible: true },
    ]);
    expect(scan.inaccessible).toEqual(['/storage/Android/data']);
    expect(scan.hidden).toEqual([]);
  });
});
