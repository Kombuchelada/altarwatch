// The page: web/ built into dist/, which the server serves. `pnpm dev` runs
// Vite against a server on :8080 (`pnpm demo` starts a made-up one).

import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const here = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  root: `${here}web`,
  base: '/',
  plugins: [react()],
  build: { outDir: `${here}dist`, emptyOutDir: true },
  server: { proxy: { '/api': 'http://127.0.0.1:8080' } },
});
