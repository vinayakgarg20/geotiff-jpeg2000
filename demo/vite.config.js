import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const here = (path) => fileURLToPath(new URL(path, import.meta.url));

// geotiff-tilesource 2.3.2's build points at its worker with a root-relative URL,
// new URL("/assets/tiff.worker-….js", import.meta.url), which Vite's production build looks
// for in publicDir. The file ships next to the module, so make the URL relative to it.
const relativeTiffWorker = {
  name: 'relative-geotiff-tilesource-worker',
  transform(code, id) {
    if (id.includes('/geotiff-tilesource/dist/') && code.includes('"/assets/tiff.worker-')) {
      return code.replaceAll('"/assets/tiff.worker-', '"./assets/tiff.worker-');
    }
    return undefined;
  },
};

// Resolves the package by name from its build, the way an application would import it.
// DEMO_BASE is the path the built demo is served under (GitHub Pages: /geotiff-jpeg2000/).
export default defineConfig({
  root: here('.'),
  base: process.env.DEMO_BASE ?? '/',
  publicDir: here('../test/fixtures'),
  resolve: {
    alias: [
      { find: /^geotiff-jpeg2000\/worker$/, replacement: here('../dist/worker.js') },
      { find: /^geotiff-jpeg2000\/geotiff-worker$/, replacement: here('../dist/geotiff-worker.js') },
      { find: /^geotiff-jpeg2000$/, replacement: here('../dist/index.js') },
    ],
  },
  plugins: [relativeTiffWorker],
  worker: { format: 'es' },
  build: {
    outDir: here('../demo-dist'),
    emptyOutDir: true,
    rollupOptions: { input: { index: here('index.html'), decode: here('decode.html') } },
  },
});
