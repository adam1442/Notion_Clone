// Multi-chunk build used only for bundle analysis (the shipped dist/index.html is single-file by contract).
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export default defineConfig({
  root,
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': path.resolve(root, 'src') } },
  build: { outDir: path.resolve(root, '.bundle-report'), emptyOutDir: true, chunkSizeWarningLimit: 100000, sourcemap: false },
  logLevel: 'error',
});
