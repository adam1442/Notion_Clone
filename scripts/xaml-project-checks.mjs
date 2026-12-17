// Bundles and runs the X2 project-intelligence self-checks under node (same suite as #/dev/xaml-project).
import { build } from 'esbuild';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const root = path.resolve(new URL('..', import.meta.url).pathname);
const out = path.join(root, 'node_modules/.cache/xaml-project-checks.mjs');
await build({
  stdin: {
    contents: `export { runProjectChecks } from './src/features/xaml/project/dev/selfChecks';`,
    resolveDir: root, loader: 'ts',
  },
  bundle: true, format: 'esm', platform: 'node', outfile: out, alias: { '@': path.join(root, 'src') }, logLevel: 'error',
  loader: { '.css': 'empty' },
});
const m = await import(pathToFileURL(out).href);
const s = await m.runProjectChecks();
let failed = 0;
for (const r of s.results) if (!r.ok) { failed++; console.log(`FAIL [${r.group}] ${r.name}: ${r.detail}`); }
const byGroup = {};
for (const r of s.results) (byGroup[r.group] ??= { ok: 0, fail: 0 })[r.ok ? 'ok' : 'fail']++;
console.log(JSON.stringify(byGroup), `${s.ms.toFixed(0)} ms`);
console.log(failed ? `${failed} FAILED` : `all ${s.results.length} checks passed`);
process.exit(failed ? 1 : 0);
