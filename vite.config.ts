import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'path';

export default defineConfig({
  base: './',
  plugins: [react(), !process.env.VITEST && tailwindcss()].filter(Boolean),
  resolve: { alias: { '@': path.resolve(__dirname, './src') } },
  server: { port: 3100, host: '0.0.0.0' },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
    css: false,
    pool: 'threads',
  },
});
