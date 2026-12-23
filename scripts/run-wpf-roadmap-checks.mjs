// Usage: node scripts/run-wpf-roadmap-checks.mjs   — runs EVERY headless suite of the WPF roadmap (W1…W5 append theirs below).
import { spawnSync } from 'node:child_process';

const suites = [
  ['xaml core', ['scripts/xaml-checks.mjs']],
  ['xaml project', ['scripts/xaml-project-checks.mjs']],
  ['xaml x3', ['scripts/xaml-x3-checks.mjs']],
  // W3: the 8 "Linux-only" failures of this suite were really Restricted Mode (isTrusted() false headless); the suite now marks the fake workspace trusted → 0 known failures.
  ['xaml preview', ['scripts/run-ts-check.mjs', 'scripts/xaml-preview-checks.ts']],
  ['case collisions', ['scripts/check-case-collisions.mjs']],
  ['W1 typing harness', ['scripts/run-ts-check.mjs', 'scripts/xaml-typing-checks.ts']],
  ['W2 modern XAML core', ['scripts/run-ts-check.mjs', 'scripts/xaml-w2-checks.ts']],
  ['W3 preview v2 / fonts / runtime', ['scripts/run-ts-check.mjs', 'scripts/xaml-w3-checks.ts']],
  ['W4 preview sessions / budget / isolate', ['scripts/run-ts-check.mjs', 'scripts/xaml-preview-sessions-checks.ts']],
  ['W5 C# 14/15 declaration index', ['scripts/run-ts-check.mjs', 'scripts/xaml-w5-csharp-checks.ts']],
  ['W5 Monarch C# 15 keywords', ['scripts/run-ts-check.mjs', 'scripts/xaml-w5-monarch-checks.ts']],
  ['W5 inspections + fixes', ['scripts/run-ts-check.mjs', 'scripts/xaml-w5-inspections-checks.ts']],
  ['W5 project inspections / C# 15 VMs', ['scripts/run-ts-check.mjs', 'scripts/xaml-w5-project-checks.ts']],
  ['W5 .NET 11 SDK/runtime logic', ['scripts/run-ts-check.mjs', 'scripts/xaml-w5-dotnet-checks.ts']],
  ['W5 duplicate ids', ['scripts/check-ids.mjs']],
  ['W5 perf budgets', ['--expose-gc', 'scripts/run-ts-check.mjs', 'scripts/perf-wpf-budget.ts']],
];

let failed = 0;
const rows = [];
for (const [name, args, opt] of suites) {
  const t0 = Date.now();
  const r = spawnSync(process.execPath, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const out = `${r.stdout}${r.stderr}`;
  let ok = r.status === 0;
  let note = '';
  if (!ok && opt?.knownFailing) {
    const m = /(\d+) FAILED/.exec(out);
    if (m && Number(m[1]) <= opt.knownFailing) {
      ok = true;
      note = `(${m[1]} known Linux-only failures)`;
    }
  }
  if (!ok) {
    failed++;
    console.log(out.split('\n').slice(-40).join('\n'));
  }
  rows.push(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(20)} ${((Date.now() - t0) / 1000).toFixed(1)}s ${note}`);
}
console.log(`\n${rows.join('\n')}`);
process.exit(failed ? 1 : 0);
