import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const root = path.dirname(fileURLToPath(import.meta.url));

// Unit tests run in plain Node (no DOM, no Monaco). Specs import `describe/it/expect` explicitly (no globals),
// so vitest types never leak into application code. The older esbuild-based `scripts/*-checks.ts` harness is unrelated
// and keeps running through `scripts/run-wpf-roadmap-checks.mjs`.
export default defineConfig({
  resolve: {
    alias: { '@': path.resolve(root, 'src') },
  },
  test: {
    environment: 'node',
    globals: false,
    // Monaco ships ESM that imports CSS: it has to go through Vite's transform (only the jsdom editor suite loads it).
    server: { deps: { inline: ['monaco-editor'] } },
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'tests/**/*.test.ts'],
  },
});
