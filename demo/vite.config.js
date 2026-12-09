import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

// Resolves the package by name from its build, the way an application would import it.
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  publicDir: fileURLToPath(new URL('../test/fixtures', import.meta.url)),
  resolve: {
    alias: [
      { find: /^geotiff-jpeg2000\/worker$/, replacement: fileURLToPath(new URL('../dist/worker.js', import.meta.url)) },
      { find: /^geotiff-jpeg2000\/geotiff-worker$/, replacement: fileURLToPath(new URL('../dist/geotiff-worker.js', import.meta.url)) },
      { find: /^geotiff-jpeg2000$/, replacement: fileURLToPath(new URL('../dist/index.js', import.meta.url)) },
    ],
  },
  worker: { format: 'es' },
});
