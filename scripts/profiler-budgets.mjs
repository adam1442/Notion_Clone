#!/usr/bin/env node
// Compares the numbers written by the profiler's Perf tests (KK_PERF_OUT, JSON lines) with docs/profiler/budgets.json,
// prints a Markdown table (also into $GITHUB_STEP_SUMMARY) and fails on a regression above the tolerance.
//   node scripts/profiler-budgets.mjs <perf.jsonl> [--out table.md]
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function evaluate(budgets, lines) {
  const measured = new Map();
  for (const line of lines.split('\n').filter((l) => l.trim())) {
    const { metric, value } = JSON.parse(line);
    measured.set(metric, Math.max(value, measured.get(metric) ?? -Infinity)); // worst run wins
  }
  const failures = [];
  const rows = Object.entries(budgets.metrics).map(([id, m]) => {
    const value = measured.get(id);
    const limit = m.baseline === undefined ? undefined : m.baseline * (1 + budgets.tolerance);
    let status = 'reported';
    if (value === undefined) status = 'not measured';
    else if (limit !== undefined) status = value > limit ? 'REGRESSION' : m.spec !== undefined && value > m.spec ? 'over product budget' : 'ok';
    // A budgeted number that silently disappears is a failure too.
    if (status === 'REGRESSION' || (status === 'not measured' && limit !== undefined)) failures.push(`${id}: ${status}${value === undefined ? '' : ` (${value} ${m.unit} > ${limit} ${m.unit})`}`);
    return `| ${m.what} | ${value ?? '—'} | ${limit === undefined ? '—' : Math.round(limit)} | ${m.spec ?? '—'} | ${m.unit} | ${status} |`;
  });
  const table = ['## Profiler budgets', '', '| What | Measured | Fails above | Product budget | Unit | Status |', '|---|---:|---:|---:|---|---|', ...rows, ''].join('\n');
  return { table, failures };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [file, flag, out] = process.argv.slice(2);
  const budgets = JSON.parse(readFileSync(new URL('../docs/profiler/budgets.json', import.meta.url), 'utf8'));
  const { table, failures } = evaluate(budgets, readFileSync(file, 'utf8'));
  console.log(table);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, table + '\n');
  if (flag === '--out' && out) writeFileSync(out, table);
  if (failures.length) {
    console.error(`Budget check failed:\n  ${failures.join('\n  ')}`);
    process.exit(1);
  }
}
