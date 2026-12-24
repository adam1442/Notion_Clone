// Usage: node scripts/run-ts-check.mjs scripts/xaml-typing-checks.ts   (W1: typing simulator + round-trip properties)
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import * as demo from '../tests/fixtures/xamlSamples';
import { FIXTURES } from '../tests/checks/xaml/fixtures';
import { makeService } from '../tests/checks/xaml/selfChecksService';
import { Buffer } from '../tests/checks/xaml/typing/buffer';
import { bigDocument, EDGE_FIXTURES } from '../tests/checks/xaml/typing/edgeFixtures';
import { runProperties, type CaseResult } from '../tests/checks/xaml/typing/props';
import { REAL_CASES } from '../tests/checks/xaml/typing/realCases';
import { runScenarios } from '../tests/checks/xaml/typing/scenarios';
import { parseXaml } from '@/features/xaml/parser/parse';

const errors = (t: string): number => parseXaml(t, 0).diagnostics.filter((d) => d.severity === 'error').length;

// ───────────── fixtures ─────────────
const all: { id: string; text: string }[] = [];
const skipped: string[] = [];
const add = (id: string, text: unknown): void => {
  if (typeof text !== 'string' || !text.trimStart().startsWith('<')) return;
  if (errors(text) > 0) skipped.push(id);
  else all.push({ id, text });
};
for (const [k, v] of Object.entries(demo)) add(`demo:${k}`, v);
for (const f of FIXTURES) add(`dev:${f.id}`, f.text);
const walk = (dir: string, out: string[] = []): string[] => {
  if (!existsSync(dir)) return out;
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(xaml|xaml\.txt)$/i.test(n)) out.push(p);
  }
  return out;
};
for (const f of [...walk('docs/fixtures'), ...walk('src/features/project/templates/text/wpf')]) {
  const raw = readFileSync(f, 'utf8');
  // templates carry $placeholders$: replace them with identifiers so they are well-formed XAML
  add(`file:${f.split('/').slice(-2).join('/')}`, raw.replace(/\$[A-Za-z_]+\$/g, 'Placeholder').replace(/\{\{[^}]*\}\}/g, 'Placeholder'));
}
for (const e of EDGE_FIXTURES) {
  add(`edge:${e.id}`, e.text);
  add(`edge-crlf:${e.id}`, e.text.replace(/\n/g, '\r\n'));
}
const edgeCount = EDGE_FIXTURES.length;

// ───────────── properties ─────────────
const t0 = performance.now();
const results: CaseResult[] = runProperties(all, { perFixture: 10, perFixtureAttrs: 8 });
const propMs = performance.now() - t0;

// ───────────── scenarios (hand-written expectations) + perf ─────────────
const scen = runScenarios(makeService, bigDocument);

// ───────────── differential: the cases the real-Monaco dev route runs, through the simulator ─────────────
for (const c of REAL_CASES.filter((x) => !x.realOnly)) {
  const got = Buffer.from(c.src, { tagPairSync: c.tagPairSync ?? true }).play(c.keys).result();
  scen.results.push({ group: 'S-realcases', name: c.name, ok: got === c.want, detail: got === c.want ? undefined : `got ${JSON.stringify(got)} want ${JSON.stringify(c.want)}` });
}

// ───────────── report ─────────────
const group = (p: string): string => p.split(' ')[0];
const table = new Map<string, { ok: number; fail: number }>();
for (const r of results) {
  const g = group(r.prop);
  const t = table.get(g) ?? { ok: 0, fail: 0 };
  r.ok ? t.ok++ : t.fail++;
  table.set(g, t);
}
for (const r of scen.results) {
  const t = table.get(r.group) ?? { ok: 0, fail: 0 };
  r.ok ? t.ok++ : t.fail++;
  table.set(r.group, t);
}
console.log(`fixtures: ${all.length} well-formed (${edgeCount} hand-written edge fixtures, ${edgeCount} CRLF twins), ${skipped.length} skipped as not well-formed: ${skipped.slice(0, 8).join(', ')}`);
console.log('group'.padEnd(34), 'PASS'.padStart(6), 'FAIL'.padStart(6));
let pass = 0;
let fail = 0;
for (const [g, t] of [...table.entries()].sort()) {
  console.log(g.padEnd(34), String(t.ok).padStart(6), String(t.fail).padStart(6), t.fail ? '  <-- FAIL' : '');
  pass += t.ok;
  fail += t.fail;
}
const bad = [...results.filter((r) => !r.ok).map((r) => `${r.fixture} :: ${r.prop} :: ${r.detail}`), ...scen.results.filter((r) => !r.ok).map((r) => `${r.group} :: ${r.name} :: ${r.detail}`)];
bad.slice(0, 30).forEach((b) => console.log('FAIL', b));
if (bad.length > 30) console.log(`… and ${bad.length - 30} more failures`);
console.log(`generated cases: ${results.length} (property runner ${propMs.toFixed(0)} ms) + ${scen.results.length} scenarios`);
for (const l of scen.timings) console.log('timing', l);
console.log(fail === 0 && results.length >= 400 ? `all ${pass} typing checks passed` : `${fail} typing checks FAILED (${pass} passed, ${results.length} generated)`);
process.exit(fail === 0 && results.length >= 400 ? 0 : 1);
