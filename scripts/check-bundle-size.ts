/**
 * Bundle-size budget (rule 8): the *initial* JavaScript of the code-split build must stay under 250 KB gzipped.
 * Build first: `DAFTAR_MULTI_FILE=1 npx vite build --outDir dist-multi && npm run check:size`.
 * "Initial" = every script and modulepreload referenced by index.html (lazy chunks are loaded on demand).
 */
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

const BUDGET_KB = 250;
const dir = process.argv[2] ?? 'dist-multi';
const html = readFileSync(path.join(dir, 'index.html'), 'utf8');
const refs = [...html.matchAll(/(?:src|href)="\.?\/?(assets\/[^"]+\.js)"/g)].map(
  (m) => m[1] as string,
);
if (refs.length === 0)
  throw new Error(`No script found in ${dir}/index.html: did the multi-file build run?`);

let total = 0;
for (const ref of new Set(refs)) {
  const size = gzipSync(readFileSync(path.join(dir, ref))).length;
  total += size;
  console.log(`${(size / 1024).toFixed(1).padStart(8)} KB  ${ref}`);
}
const lazy = readdirSync(path.join(dir, 'assets')).filter(
  (f) => f.endsWith('.js') && !refs.some((r) => r.endsWith(f)),
);
console.log(
  `\nInitial JS (gzip): ${(total / 1024).toFixed(1)} KB  (budget ${BUDGET_KB} KB); ${lazy.length} lazy chunks`,
);
if (total / 1024 > BUDGET_KB) {
  console.error('Over budget.');
  process.exitCode = 1;
}
