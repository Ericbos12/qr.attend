import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const siteRoot = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root: siteRoot,
  base: '/',
  publicDir: false,
  build: {
    outDir: path.join(siteRoot, 'dist'),
    emptyOutDir: true,
    rollupOptions: {
      input: path.join(siteRoot, 'motion-controller.jsx'),
      output: {
        entryFileNames: 'motion-controller.js',
        chunkFileNames: 'assets/[name]-[hash].js',
      },
    },
  },
});
