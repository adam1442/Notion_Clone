// Bundles and runs the XAML self-checks (and Monaco's own Monarch compile of the XAML grammar) under node.
import { build } from 'esbuild';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const root = path.resolve(new URL('..', import.meta.url).pathname);
const out = path.join(root, 'node_modules/.cache/xaml-checks.mjs');
await build({
  stdin: {
    contents: `import { runAllChecks } from './src/features/xaml/dev/selfChecks';
import { xamlMonarch } from './src/features/xaml/highlight/monarch';
import { compile } from './node_modules/monaco-editor/esm/vs/editor/standalone/common/monarch/monarchCompile.js';
export { runAllChecks, xamlMonarch, compile };`,
    resolveDir: root, loader: 'ts',
  },
  bundle: true, format: 'esm', platform: 'node', outfile: out, alias: { '@': path.join(root, 'src') }, logLevel: 'error',
  external: [], loader: { '.css': 'empty' },
});
const m = await import(pathToFileURL(out).href);
let failed = 0;
try {
  const lexer = m.compile('xaml', m.xamlMonarch);
  console.log('Monarch grammar compiles:', Object.keys(lexer.tokenizer).length, 'states');
} catch (e) {
  failed++;
  console.log('FAIL Monarch compile:', e.message);
}
const s = m.runAllChecks();
for (const r of s.results) if (!r.ok) { failed++; console.log(`FAIL [${r.group}] ${r.name}: ${r.detail}`); }
const byGroup = {};
for (const r of s.results) (byGroup[r.group] ??= { ok: 0, fail: 0 })[r.ok ? 'ok' : 'fail']++;
console.log(JSON.stringify(byGroup), `catalog types: ${s.catalogTypes}`, `5k-line parse: ${s.perf.ms.toFixed(1)} ms`, `1MB-class parse: ${s.perf.mbMs.toFixed(0)} ms`);
console.log(failed ? `${failed} FAILED` : `all ${s.results.length} checks passed`);
process.exit(failed ? 1 : 0);
