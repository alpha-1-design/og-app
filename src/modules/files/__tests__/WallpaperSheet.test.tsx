import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { OgItem } from '../../../types/OgItem';

const mocks = vi.hoisted(() => ({
  handlers: [] as Array<() => void>,
  setWallpaper: vi.fn(async () => undefined),
  setLiveWallpaper: vi.fn(async () => undefined),
}));

vi.mock('../../../services/backNavigation', () => ({
  useBackClose: (handler: () => void) => {
    mocks.handlers.push(handler);
  },
}));

vi.mock('../../../platform/runtime', () => ({
  getPlatform: () => ({ kind: 'capacitor' }),
}));

vi.mock('../../../platform/capacitor/deviceScanner', () => ({
  deviceScanner: {
    setWallpaper: mocks.setWallpaper,
    setLiveWallpaper: mocks.setLiveWallpaper,
  },
}));

import { WallpaperSheet } from '../WallpaperSheet';

const photo: OgItem = {
  id: 'photo-1',
  kind: 'image',
  title: 'sunset.jpg',
  mime: 'image/jpeg',
  size: 100,
  blobKey: null,
  sourceDevice: 'device',
  createdAt: 0,
  modifiedAt: 0,
  tags: [],
  collections: [],
  flags: { pinned: false, hidden: false, vault: false },
  metadata: {},
};

let container: HTMLDivElement;
let root: Root;

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  mocks.handlers.length = 0;
  mocks.setWallpaper.mockClear();
  mocks.setLiveWallpaper.mockClear();
});

describe('WallpaperSheet', () => {
  it('registers Android Back to close the sheet itself', () => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    const onClose = vi.fn();

    act(() => root.render(<WallpaperSheet photo={photo} onClose={onClose} />));

    expect(mocks.handlers).toHaveLength(1);
    act(() => mocks.handlers[0]());
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
