import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { PhotoEditor } from '../PhotoEditor';

// jsdom has no ResizeObserver; the editor measures its host with one.
class ResizeObserverStub {
  observe(): void {}
  disconnect(): void {}
  unobserve(): void {}
}
(window as unknown as { ResizeObserver: unknown }).ResizeObserver = ResizeObserverStub;

describe('PhotoEditor', () => {
  let container: HTMLDivElement;
  let root: Root;

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('mounts the photo element before it is measured (the old gate deadlocked onLoad)', () => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root.render(
        <PhotoEditor
          src="data:image/jpeg;base64,AAAA"
          mode="draw"
          onCancel={() => undefined}
          onSave={() => undefined}
        />,
      );
    });
    const image = container.querySelector('img');
    // The editor measures its host before the photo reports its size. If the
    // <img> were only rendered once fitted dimensions exist, nothing would
    // ever fire onLoad and the editor would stay black forever.
    expect(image).not.toBeNull();
    expect(image?.getAttribute('src')).toBe('data:image/jpeg;base64,AAAA');
  });
});
