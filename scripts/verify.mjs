#!/usr/bin/env node
// One-command verification ladder.
//   node scripts/verify.mjs        fast: workflows + case collisions + tsc + WPF roadmap suites + vitest
//   node scripts/verify.mjs --ci   additionally runs the production build, the demo-leftover check and the size report
// Every step is run even if an earlier one fails (so a single run shows all problems); the exit code is non-zero if any failed.
import { spawnSync } from 'node:child_process';

const withBuild = process.argv.includes('--ci');
const node = process.execPath;
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';

const steps = [
  { name: 'workflow YAML', command: node, args: ['scripts/validate-workflows.mjs'] },
  { name: 'case collisions', command: node, args: ['scripts/check-case-collisions.mjs'] },
  { name: 'plugin manifests', command: node, args: ['scripts/check-plugins.mjs'] },
  { name: 'tsc --noEmit', command: npx, args: ['tsc', '--noEmit'] },
  { name: 'WPF roadmap suites', command: node, args: ['scripts/run-wpf-roadmap-checks.mjs'] },
  { name: 'vitest', command: npx, args: ['vitest', 'run'] },
];
if (withBuild) {
  steps.push({ name: 'npm run build', command: process.platform === 'win32' ? 'npm.cmd' : 'npm', args: ['run', 'build'] });
  steps.push({ name: 'no demo code in bundle', command: node, args: ['scripts/check-bundle.mjs', '--assert-only'] });
  steps.push({ name: 'bundle size', command: node, args: ['scripts/report-size.mjs'] });
}

const results = [];
for (const step of steps) {
  console.log(`\n=== ${step.name} ===`);
  const started = Date.now();
  const result = spawnSync(step.command, step.args, { stdio: 'inherit', shell: process.platform === 'win32' });
  results.push({ name: step.name, ok: result.status === 0, seconds: (Date.now() - started) / 1000 });
}

console.log('\n=== summary ===');
for (const result of results) {
  console.log(`${result.ok ? 'PASS' : 'FAIL'}  ${result.name}  (${result.seconds.toFixed(1)}s)`);
}
process.exit(results.every((result) => result.ok) ? 0 : 1);
