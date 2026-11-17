import { getPlatform } from '../platform/runtime';
import type { ChromeInsets } from '../platform/capacitor/windowChrome';

function applyInsets(insets: ChromeInsets): void {
  const style = document.documentElement.style;
  style.setProperty('--safe-area-inset-top', `${insets.top}px`);
  style.setProperty('--safe-area-inset-right', `${insets.right}px`);
  style.setProperty('--safe-area-inset-bottom', `${insets.bottom}px`);
  style.setProperty('--safe-area-inset-left', `${insets.left}px`);
}

/** Converts the browser's computed `rgb()/rgba()` colour into `#rrggbb` plus its perceived brightness. */
export function parseCssColor(value: string): { hex: string; light: boolean } | null {
  const match = value.match(/rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:[\s,/]+([\d.]+))?/i);
  if (!match) return null;
  const [r, g, b] = [match[1], match[2], match[3]].map((part) => Math.min(255, Number(part)));
  const alpha = match[4] === undefined ? 1 : Number(match[4]);
  if (alpha === 0) return null;
  const hex = `#${[r, g, b].map((part) => part.toString(16).padStart(2, '0')).join('')}`;
  const light = (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.55;
  return { hex, light };
}

/**
 * Keeps the Android window edge to edge: feeds the real system-bar insets to the page as
 * CSS variables and matches the status/navigation bar icons to the active OG theme.
 */
export async function startWindowChrome(): Promise<void> {
  if (getPlatform().kind !== 'capacitor') return;
  const { windowChrome } = await import('../platform/capacitor/windowChrome');

  void windowChrome.getInsets().then(applyInsets).catch(() => undefined);
  void windowChrome.addListener('insets', applyInsets).catch(() => undefined);

  const syncTheme = () => {
    const parsed =
      parseCssColor(getComputedStyle(document.body).backgroundColor) ??
      parseCssColor(getComputedStyle(document.documentElement).backgroundColor);
    if (!parsed) return;
    void windowChrome.setTheme({ background: parsed.hex, darkIcons: parsed.light }).catch(() => undefined);
  };

  new MutationObserver(syncTheme).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  });
  window.requestAnimationFrame(syncTheme);
}
