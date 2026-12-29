import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';

const alias = { '@shared': resolve('src/shared') };

export default defineConfig({
  main: {
    resolve: { alias },
    build: {
      rolldownOptions: {
        input: {
          index: resolve('src/main/index.ts'),
          'import-worker': resolve('src/main/import-worker.ts'),
        },
      },
    },
  },
  preload: {
    resolve: { alias },
    // A sandboxed preload can only be loaded as CommonJS.
    build: { rolldownOptions: { output: { format: 'cjs', entryFileNames: '[name].cjs' } } },
  },
  renderer: {
    resolve: { alias },
    plugins: [react()],
    // Found only when first used, they would make the development server reload the open table.
    optimizeDeps: {
      include: ['@pdf-lib/fontkit', 'cannon-es', 'pdf-lib', 'pdfjs-dist', 'pixi.js', 'three'],
    },
  },
});
