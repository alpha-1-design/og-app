import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { IncomingMedia as IncomingPayload } from '../../platform/capacitor/intentRouter';
import type { OgItem } from '../../types/OgItem';

const mocks = vi.hoisted(() => ({
  platform: 'capacitor' as 'web' | 'capacitor',
  consume: vi.fn(async (): Promise<IncomingPayload | null> => null),
  subscribe: vi.fn(),
  play: vi.fn(() => undefined),
}));

vi.mock('../../platform/runtime', () => ({
  getPlatform: () => ({
    kind: mocks.platform,
    filesystem: { readUriBytes: async () => new Uint8Array([1, 2, 3]) },
  }),
}));

vi.mock('../../platform/capacitor/intentRouter', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../platform/capacitor/intentRouter')>();
  return {
    ...actual,
    intentRouter: {
      consumeIncomingMedia: mocks.consume,
      onIncomingMedia: mocks.subscribe,
    },
  };
});

vi.mock('../../store/usePlayerStore', () => ({
  entryFrom: (item: OgItem) => ({ id: item.id, kind: item.kind, title: item.title, uri: item.sourcePath }),
  usePlayerStore: { getState: () => ({ play: mocks.play }) },
}));

vi.mock('../../modules/files/PhotoViewer', () => ({
  PhotoViewer: ({ photos }: { photos: OgItem[] }) => (
    <div aria-label="photo viewer" data-title={photos[0]?.title ?? ''} />
  ),
}));

vi.mock('../../modules/files/TextViewer', () => ({
  TextViewer: () => <div aria-label="text viewer" />,
}));

vi.mock('../../modules/files/EpubReader', () => ({
  EpubReader: () => <div aria-label="epub reader" />,
}));

vi.mock('../../modules/documents/DocumentReader', () => ({
  DocumentReader: () => <div aria-label="document reader" />,
}));

import { IncomingMedia } from '../IncomingMedia';
import { kindForMime } from '../../platform/capacitor/intentRouter';

describe('IncomingMedia', () => {
  let container: HTMLDivElement;
  let root: Root;

  async function mount(): Promise<HTMLDivElement> {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => {
      root.render(<IncomingMedia />);
    });
    // Drain the consume promise so the effect's handler has run.
    await act(async () => {
      for (let tick = 0; tick < 12; tick += 1) await Promise.resolve();
    });
    return container;
  }

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    mocks.consume.mockClear();
    mocks.subscribe.mockClear();
    mocks.play.mockClear();
    mocks.platform = 'capacitor';
  });

  it('routes a shared video straight into the player', async () => {
    mocks.consume.mockResolvedValue({ action: 'send', uri: 'content://media/external/video/1', mime: 'video/mp4', title: 'clip.mp4' });
    await mount();
    expect(mocks.play).toHaveBeenCalledTimes(1);
    expect(mocks.play).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'incoming-content://media/external/video/1', kind: 'video', uri: 'content://media/external/video/1' }),
      expect.anything(),
    );
    expect(container.querySelector('[aria-label="photo viewer"]')).toBeNull();
  });

  it('opens a shared photo in the full-screen viewer', async () => {
    mocks.consume.mockResolvedValue({ action: 'view', uri: 'content://media/external/images/2', mime: 'image/jpeg', title: 'IMG_1.jpg' });
    await mount();
    expect(mocks.play).not.toHaveBeenCalled();
    expect(container.querySelector('[aria-label="photo viewer"]')).not.toBeNull();
  });

  it('treats the matroska alias as video and opens documents in the reader', async () => {
    mocks.consume.mockResolvedValue({ action: 'view', uri: 'content://files/3', mime: 'application/x-matroska', title: 'movie.mkv' });
    await mount();
    expect(mocks.play).toHaveBeenCalledTimes(1);
    mocks.play.mockClear();

    mocks.consume.mockResolvedValue({ action: 'view', uri: 'content://files/4', mime: 'application/pdf', title: 'doc.pdf' });
    act(() => root.unmount());
    await mount();
    expect(mocks.play).not.toHaveBeenCalled();
    expect(container.querySelector('[aria-label="photo viewer"]')).toBeNull();
    // The PDF path reads the URI, then mounts the lazy reader.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(
      container.querySelector('[aria-label="document viewer"]') ?? container.querySelector('[aria-label="document reader"]'),
    ).not.toBeNull();
  });

  it('opens a shared EPUB in the book reader and text in the text viewer', async () => {
    mocks.consume.mockResolvedValue({ action: 'view', uri: 'content://files/5', mime: 'application/epub+zip', title: 'Dune.epub' });
    await mount();
    expect(container.querySelector('[aria-label="epub reader"]')).not.toBeNull();

    act(() => root.unmount());
    mocks.consume.mockResolvedValue({ action: 'view', uri: 'content://files/6', mime: 'text/plain', title: 'notes.txt' });
    await mount();
    expect(container.querySelector('[aria-label="text viewer"]')).not.toBeNull();
  });

  it('replaces the open viewer when another file is shared', async () => {
    let incoming: ((media: IncomingPayload) => void) | null = null;
    mocks.subscribe.mockImplementation((handler: (media: IncomingPayload) => void) => {
      incoming = handler;
      return () => undefined;
    });
    await mount();
    expect(incoming).not.toBeNull();

    act(() => incoming!({ action: 'view', uri: 'content://images/10', mime: 'image/jpeg', title: 'first.jpg' }));
    act(() => incoming!({ action: 'view', uri: 'content://images/11', mime: 'image/jpeg', title: 'second.jpg' }));

    const viewers = container.querySelectorAll('[aria-label="photo viewer"]');
    expect(viewers).toHaveLength(1);
    expect(viewers[0].getAttribute('data-title')).toBe('second.jpg');
  });

  it('does nothing on the web platform', async () => {
    mocks.platform = 'web';
    await mount();
    expect(mocks.consume).not.toHaveBeenCalled();
    expect(mocks.subscribe).not.toHaveBeenCalled();
    expect(mocks.play).not.toHaveBeenCalled();
  });

  it('maps mimes to kinds for routing decisions', async () => {
    expect(kindForMime('image/HEIC')).toBe('image');
    expect(kindForMime('video/mp4')).toBe('video');
    expect(kindForMime('application/x-matroska')).toBe('video');
    expect(kindForMime('audio/x-ape')).toBe('audio');
    expect(kindForMime('application/pdf')).toBe('document');
    expect(kindForMime('application/epub+zip')).toBe('document');
    expect(kindForMime('text/plain')).toBe('document');
    expect(kindForMime('application/vnd.openxmlformats-officedocument.wordprocessingml.document')).toBeNull();
  });
});
