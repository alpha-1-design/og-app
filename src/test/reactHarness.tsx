import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';

const unmounts: Array<() => void> = [];
const roots = new WeakMap<HTMLElement, Root>();

export function render(element: ReactElement): HTMLElement {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  act(() => root.render(element));
  roots.set(container, root);
  unmounts.push(() => {
    act(() => root.unmount());
    container.remove();
  });
  return container;
}

export function rerender(container: HTMLElement, element: ReactElement): void {
  const root = roots.get(container);
  if (!root) throw new Error('Expected a mounted root');
  act(() => root.render(element));
}

export function cleanup(): void {
  unmounts.splice(0).forEach((unmount) => unmount());
}

export function click(element: Element | null): void {
  if (!element) throw new Error('Expected a clickable element');
  act(() => element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })));
}

/** Sheets portal to <body>, so look in the render root first, then the document. */
function searchScopes(root: ParentNode): ParentNode[] {
  return root === document ? [root] : [root, document];
}

export function findButton(root: ParentNode, name: string | RegExp): HTMLButtonElement | null {
  for (const scope of searchScopes(root)) {
    const found = [...scope.querySelectorAll('button')].find((button) => {
      const accessibleName = button.getAttribute('aria-label') ?? button.textContent?.replace(/\s+/g, ' ').trim() ?? '';
      return typeof name === 'string' ? accessibleName === name : name.test(accessibleName);
    });
    if (found) return found;
  }
  return null;
}

export function findHeading(root: ParentNode, name: string): HTMLHeadingElement | null {
  for (const scope of searchScopes(root)) {
    const found = [...scope.querySelectorAll<HTMLHeadingElement>('h1,h2,h3,h4,h5,h6')].find((heading) => heading.textContent?.trim() === name);
    if (found) return found;
  }
  return null;
}

export function findText(root: ParentNode, text: string): Element | null {
  for (const scope of searchScopes(root)) {
    const found = [...scope.querySelectorAll('*')].find((element) => element.childElementCount === 0 && element.textContent?.trim() === text);
    if (found) return found;
  }
  return null;
}

export function findSection(root: ParentNode, name: string): HTMLElement | null {
  for (const scope of searchScopes(root)) {
    const found = [...scope.querySelectorAll<HTMLElement>('section[aria-labelledby]')].find((section) => {
      const id = section.getAttribute('aria-labelledby');
      return Boolean(id && section.querySelector(`[id="${id}"]`)?.textContent?.trim() === name);
    });
    if (found) return found;
  }
  return null;
}

export function changeInput(input: HTMLInputElement | null, value: string): void {
  if (!input) throw new Error('Expected an input');
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value);
  act(() => input.dispatchEvent(new Event('input', { bubbles: true })));
}

export function changeSelect(select: HTMLSelectElement | null, value: string): void {
  if (!select) throw new Error('Expected a select');
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set?.call(select, value);
  act(() => select.dispatchEvent(new Event('change', { bubbles: true })));
}

export function pressEscape(): void {
  act(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
}
