#!/usr/bin/env node
// Regenerates docs/plugins/glsl/{DIAGNOSTICS,CATALOG}.md from the engine tables.
import { spawnSync } from 'node:child_process';

const result = spawnSync('npx', ['vitest', 'run', 'src/plugins/builtin/glsl/__tests__/semantic/docs.test.ts'], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: { ...process.env, UPDATE_GLSL_DOCS: '1' },
});
process.exit(result.status ?? 1);
