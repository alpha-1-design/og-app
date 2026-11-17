import { registerPlugin } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';

export interface ChromeInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

interface WindowChromePlugin {
  getInsets(): Promise<ChromeInsets>;
  setTheme(options: { background?: string; darkIcons: boolean }): Promise<void>;
  addListener(eventName: 'insets', listener: (insets: ChromeInsets) => void): Promise<PluginListenerHandle>;
}

/** Native edge-to-edge window: real system-bar insets plus status/navigation bar styling. */
export const windowChrome = registerPlugin<WindowChromePlugin>('WindowChrome');
