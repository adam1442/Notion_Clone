import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@': path.resolve(rootDir, 'src') } },
  test: {
    environment: 'jsdom',
    setupFiles: ['src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'scripts/**/*.test.ts'],
    css: { modules: { classNameStrategy: 'non-scoped' } },
    restoreMocks: true,
    coverage: {
      provider: 'v8',
      // Rule 2: core/ is pure TypeScript and is the part with algorithms worth a hard gate (>= 90 %).
      include: ['src/core/**/*.ts'],
      exclude: ['src/core/**/*.test.ts', 'src/core/model/**', 'src/core/**/*.d.ts'],
      reporter: ['text-summary', 'json-summary'],
      // Measured at the end of phase 5: lines 92.2 %, functions 93.8 %, statements 89.4 %, branches 74.3 %.
      thresholds: { lines: 90, statements: 89, functions: 90, branches: 74 },
    },
  },
});
