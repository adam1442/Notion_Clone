// Bundles and runs the X3 self-checks (colors, formatter, refactorings) under node — same suite as #/dev/xaml-format.
import { build } from 'esbuild';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const root = path.resolve(new URL('..', import.meta.url).pathname);
const out = path.join(root, 'node_modules/.cache/xaml-x3-checks.mjs');
await build({
  stdin: { contents: `export { runX3Checks } from './src/features/xaml/x3/dev/selfChecks';`, resolveDir: root, loader: 'ts' },
  bundle: true, format: 'esm', platform: 'node', outfile: out, alias: { '@': path.join(root, 'src') }, logLevel: 'error',
  loader: { '.css': 'empty' },
});
const m = await import(pathToFileURL(out).href);
const s = await m.runX3Checks();
let failed = 0;
for (const r of s.results) if (!r.ok) { failed++; console.log(`FAIL [${r.group}] ${r.name}: ${r.detail}`); }
const byGroup = {};
for (const r of s.results) (byGroup[r.group] ??= { ok: 0, fail: 0 })[r.ok ? 'ok' : 'fail']++;
console.log(JSON.stringify(byGroup), `${s.ms.toFixed(0)} ms`);
console.log(failed ? `${failed} FAILED` : `all ${s.results.length} checks passed`);
process.exit(failed ? 1 : 0);
