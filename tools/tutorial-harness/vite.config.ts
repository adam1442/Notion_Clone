// npx vite -c tools/tutorial-harness/vite.config.ts   (and: node tools/tutorial-harness/bridge.mjs)
import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const here = __dirname;
const root = path.resolve(here, '../..');
export default defineConfig({
  root,
  plugins: [
    { name: 'bridge-platform', enforce: 'pre' as const, resolveId: (id: string, from?: string) => (id === './web' && from?.replace(/\\/g, '/').endsWith('src/platform/index.ts') ? path.join(here, 'bridgeEntry.ts') : null) },
    react(), tailwindcss(),
  ],
  resolve: { alias: { '@': path.resolve(root, 'src') } },
  server: { port: 4599, strictPort: true, hmr: false },
});
