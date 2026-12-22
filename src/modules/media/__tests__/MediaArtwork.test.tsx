import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { OgItem } from '../../../types/OgItem';

const mocks = vi.hoisted(() => ({
  platform: 'capacitor' as 'web' | 'capacitor',
  getArtwork: vi.fn(async () => null as string | null),
  getThumbnail: vi.fn(async () => null as string | null),
}));

vi.mock('../../../platform/runtime', () => ({
  getPlatform: () => ({ kind: mocks.platform }),
}));

vi.mock('../../../platform/capacitor/deviceScanner', () => ({
  deviceScanner: {
    getArtwork: mocks.getArtwork,
    getThumbnail: mocks.getThumbnail,
  },
}));

import { MediaArtwork } from '../MediaArtwork';

function item(id: string, kind: OgItem['kind'], mime: string): OgItem {
  return {
    id,
    kind,
    title: `${id}.file`,
    mime,
    size: 1024,
    blobKey: null,
    sourceDevice: 'test',
    createdAt: 0,
    modifiedAt: 0,
    tags: [],
    collections: [],
    flags: { pinned: false, hidden: false, vault: false },
    metadata: {},
    sourcePath: 'content://media/test/1',
  };
}

let activeRoot: Root | null = null;
let activeContainer: HTMLDivElement | null = null;

/**
 * Mounts and drains the mock → cache → state chain (several microtasks).
 * The root stays mounted so the test can read the DOM; afterEach cleans up.
 * The MediaArtwork cache is per id, so every case needs a fresh id.
 */
async function mount(item: OgItem, props: { shape?: 'circle'; monogram?: string; seed?: string } = {}): Promise<HTMLDivElement> {
  activeContainer = document.createElement('div');
  document.body.appendChild(activeContainer);
  activeRoot = createRoot(activeContainer);
  await act(async () => {
    activeRoot!.render(<MediaArtwork item={item} {...props} />);
  });
  await act(async () => {
    for (let tick = 0; tick < 6; tick += 1) await Promise.resolve();
  });
  return activeContainer;
}

afterEach(() => {
  act(() => activeRoot?.unmount());
  activeContainer?.remove();
  activeRoot = null;
  activeContainer = null;
  mocks.getArtwork.mockClear();
  mocks.getThumbnail.mockClear();
  mocks.platform = 'capacitor';
});

describe('MediaArtwork preview requests', () => {
  it('asks Android for audio artwork (embedded album art)', async () => {
    await mount(item('a1', 'audio', 'audio/mpeg'));
    expect(mocks.getArtwork).toHaveBeenCalledTimes(1);
    expect(mocks.getThumbnail).not.toHaveBeenCalled();
  });

  it('asks Android for a video frame even when the scanner left the mime empty', async () => {
    await mount(item('v1', 'video', ''));
    expect(mocks.getThumbnail).toHaveBeenCalledTimes(1);
    expect(mocks.getArtwork).not.toHaveBeenCalled();
  });

  it('asks Android for a photo preview even when the mime is unknown', async () => {
    await mount(item('p1', 'image', ''));
    expect(mocks.getThumbnail).toHaveBeenCalledTimes(1);
    expect(mocks.getArtwork).not.toHaveBeenCalled();
  });

  it('renders the returned preview', async () => {
    mocks.getThumbnail.mockResolvedValue('data:image/jpeg;base64,PREVIEW');
    const container = await mount(item('p2', 'image', 'image/jpeg'));
    const image = container.querySelector('img');
    expect(image?.getAttribute('src')).toBe('data:image/jpeg;base64,PREVIEW');
  });

  it('shows an artist monogram, not the song cover, in a circular portrait without artwork', async () => {
    const container = await mount(item('c1', 'audio', 'audio/flac'), { shape: 'circle', monogram: 'Miles Davis', seed: 'Miles Davis' });
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toBe('MD');
    expect(container.querySelector('.rounded-full')).not.toBeNull();
  });
});
