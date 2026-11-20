import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'path';

// Test-only alias: pdfjs's modern build warns when loaded under Node; the legacy
// build is the supported path there. Production keeps the modern build.
const pdfjsTestAlias = process.env.VITEST
  ? [{ find: /^pdfjs-dist$/, replacement: 'pdfjs-dist/legacy/build/pdf.mjs' }]
  : [];

export default defineConfig({
  base: './',
  plugins: [react(), !process.env.VITEST && tailwindcss()].filter(Boolean),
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
