import { defineConfig, mergeConfig } from 'vitest/config';
import base from './vitest.config';

// Windows-only end-to-end checks that need the built preview host (see .github/workflows/ci-check.yml). Not part of `vitest run`.
const config = mergeConfig(base, defineConfig({ test: { testTimeout: 120_000 } }));
config.test!.include = ['tests/e2e/**/*.e2e.ts'];

export default config;
