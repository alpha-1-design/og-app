import { defineConfig, type Plugin } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'path';
import { readFileSync } from 'node:fs';

const rawConfig = JSON.parse(
  readFileSync(new URL('./config.json', import.meta.url), 'utf8'),
) as { ui: { defaultTheme: string } };

// Test-only alias: pdfjs's modern build warns when loaded under Node; the legacy
// build is the supported path there. Production keeps the modern build.
const pdfjsTestAlias = process.env.VITEST
  ? [{ find: /^pdfjs-dist$/, replacement: 'pdfjs-dist/legacy/build/pdf.mjs' }]
  : [];

// index.html resolves the theme before any bundle exists, so its fallback theme
// is inlined from config.json instead of being duplicated by hand.
function themeBootstrapPlugin(): Plugin {
  return {
    name: 'og-theme-bootstrap',
    transformIndexHtml: {
      order: 'pre',
      handler: (html) => html.replace(/__OG_DEFAULT_THEME__/g, rawConfig.ui.defaultTheme),
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [themeBootstrapPlugin(), react(), !process.env.VITEST && tailwindcss()].filter(Boolean),
  resolve: { alias: [{ find: '@', replacement: path.resolve(__dirname, './src') }, ...pdfjsTestAlias] },
  server: { port: 3100, host: '0.0.0.0' },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
    css: false,
    pool: 'threads',
  },
});
