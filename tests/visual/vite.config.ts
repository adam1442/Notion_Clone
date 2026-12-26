// npx vite -c tests/visual/vite.config.ts   (then: node tests/visual/shoot.mjs)
import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const root = path.resolve(__dirname, '../..');
export default defineConfig({
  root: __dirname,
  plugins: [react(), tailwindcss()],
  resolve: { alias: [{ find: /^@\/app\/services$/, replacement: path.resolve(__dirname, 'services.stub.ts') }, { find: '@', replacement: path.resolve(root, 'src') }] },
  server: { port: 4599, strictPort: true, fs: { allow: [root] } },
});
