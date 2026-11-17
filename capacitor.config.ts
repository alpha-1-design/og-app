import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.og.library',
  appName: 'OG',
  webDir: 'dist',
  plugins: {
    // WindowChrome (our own plugin) owns edge-to-edge insets on every WebView version.
    SystemBars: { insetsHandling: 'disable' },
  },
};

export default config;
