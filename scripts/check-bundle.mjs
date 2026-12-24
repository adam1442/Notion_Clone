#!/usr/bin/env node
// Bundle budget report. Usage: node scripts/check-bundle.mjs [--no-build]
// The shipped dist/index.html is a single file (template contract), so chunk analysis runs a separate multi-chunk build
// into .bundle-report/ with the same sources. Size budgets fail softly (warnings only).
// `--assert-only` checks the shipped dist/index.html for demo leftovers and exits 1 if any is found (run by `verify --ci`).
import { execSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, '.bundle-report');
const INITIAL_BUDGET = 350 * 1024;
const CHUNK_BUDGET = 1.5 * 1024 * 1024;
const kb = (n) => `${(n / 1024).toFixed(1)} KB`;

// String literals survive minification, so these catch demo code that slipped back into the shipped app.
const DEMO_MARKERS = ['sampleWorkspace', 'seedSampleWorkspace', 'DemoTransport', 'C:/Demo/', 'workspace.openDemo', '#/dev/', 'Offline demo data', 'Demo server (heuristic)'];

if (process.argv.includes('--assert-only')) {
  const shipped = readFileSync(join(root, 'dist', 'index.html'), 'utf8');
  const found = DEMO_MARKERS.filter((marker) => shipped.includes(marker));
  if (found.length) {
    console.error(`dist/index.html contains demo leftovers: ${found.join(', ')}`);
    process.exit(1);
  }
  console.log(`dist/index.html: none of ${DEMO_MARKERS.length} demo markers present`);
  process.exit(0);
}

if (!process.argv.includes('--no-build') || !existsSync(out)) {
  console.log('Building multi-chunk report build…');
  execSync(`npx vite build --config ${join('scripts', 'vite.report.config.mjs')}`, { cwd: root, stdio: 'inherit' });
}

const assets = join(out, 'assets');
const files = readdirSync(assets).filter((f) => /\.(js|css)$/.test(f)).map((f) => {
  const buf = readFileSync(join(assets, f));
  return { name: f, raw: buf.length, gz: gzipSync(buf).length, src: buf.toString('utf8') };
});
const html = readFileSync(join(out, 'index.html'), 'utf8');
const initialNames = new Set([...html.matchAll(/(?:src|href)="\/?assets\/([^"]+)"/g)].map((m) => m[1]));

// Static imports of the entry chunk are part of the initial load too.
const queue = [...initialNames].filter((n) => n.endsWith('.js'));
while (queue.length) {
  const f = files.find((x) => x.name === queue.pop());
  if (!f) continue;
  for (const m of f.src.matchAll(/(?:from|import)\s*"\.\/([^"]+\.js)"/g)) {
    if (!initialNames.has(m[1])) { initialNames.add(m[1]); queue.push(m[1]); }
  }
}

console.log('\nChunk                                              raw        gzip   initial');
for (const f of files.sort((a, b) => b.gz - a.gz)) console.log(`${f.name.padEnd(48)} ${kb(f.raw).padStart(10)} ${kb(f.gz).padStart(10)}   ${initialNames.has(f.name) ? 'yes' : ''}`);

const initial = files.filter((f) => initialNames.has(f.name));
const initialJs = initial.filter((f) => f.name.endsWith('.js')).reduce((a, f) => a + f.gz, 0);
console.log(`\nInitial JS (gzip): ${kb(initialJs)}  (budget ${kb(INITIAL_BUDGET)})`);
let warned = false;
if (initialJs > INITIAL_BUDGET) { warned = true; console.warn(`⚠ initial JS exceeds the budget by ${kb(initialJs - INITIAL_BUDGET)}`); }
for (const f of files) if (f.gz > CHUNK_BUDGET) { warned = true; console.warn(`⚠ chunk ${f.name} is ${kb(f.gz)} gzip (> ${kb(CHUNK_BUDGET)})`); }

// Top contributors per big chunk: group identifiable module markers by package (best effort without sourcemaps).
const big = files.filter((f) => f.name.endsWith('.js')).sort((a, b) => b.raw - a.raw).slice(0, 3);
for (const f of big) {
  const counts = {};
  for (const m of f.src.matchAll(/node_modules\/((?:@[^/]+\/)?[^/]+)\//g)) counts[m[1]] = (counts[m[1]] ?? 0) + 1;
  const top = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => `${k}(${v})`).join(', ');
  console.log(`Top references in ${f.name}: ${top || '(minified; no path markers)'}`);
}
const single = join(root, 'dist', 'index.html');
if (existsSync(single)) console.log(`\nShipped single file dist/index.html: ${kb(statSync(single).size)} raw, ${kb(gzipSync(readFileSync(single)).length)} gzip`);
// The GLSL engine ships only inside its inlined worker: this message may appear once in the single file, never twice.
if (existsSync(single)) {
  const copies = readFileSync(single, 'utf8').split('Cannot find include file ').length - 1;
  if (copies > 1) { warned = true; console.warn(`⚠ GLSL engine is bundled ${copies} times: something on the main thread imports it`); }
}
console.log(warned ? '\nResult: WARNINGS (soft failure)' : '\nResult: within budgets');
