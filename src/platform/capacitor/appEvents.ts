import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';

/**
 * Thin wrapper around Capacitor's built-in App plugin (always present in the
 * Android core — @capacitor/app is only its typed wrapper). Hardware back
 * events and foreground/background transitions come from here; listening to
 * `backButton` also switches off Capacitor's default "go back in webview
 * history or exit" handling, which the history-sentinel scheme mis-routes.
 */
export interface AppStateEvent {
  isActive: boolean;
  isInBackground: boolean;
}

export interface BackButtonEvent {
  canGoBack: boolean;
}

interface AppEventsPlugin {
  addListener(
    eventName: 'backButton',
    listener: (event: BackButtonEvent) => void,
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'appStateChange',
    listener: (event: AppStateEvent) => void,
  ): Promise<PluginListenerHandle>;
  exitApp(): Promise<void>;
}

export const appEvents = registerPlugin<AppEventsPlugin>('App');
