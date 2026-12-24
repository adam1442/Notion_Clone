// Feature regression suites written as self-running scripts (they print PASS/FAIL lines and set the exit code).
// Vite's SSR loader runs them, so `@/` imports, `?raw` and `import.meta.glob` behave as in the app.
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '..');
const suites = readdirSync(path.join(__dirname, 'suites')).filter((name) => name.endsWith('.ts'));

describe('feature suites', () => {
  it.each(suites)('%s', (name) => {
    const run = spawnSync(process.execPath, ['scripts/run-vite-check.mjs', `tests/suites/${name}`], { cwd: root, encoding: 'utf8', timeout: 90_000 });
    expect(run.status, `${run.stdout}${run.stderr}`.slice(-4000)).toBe(0);
  }, 100_000);
});
