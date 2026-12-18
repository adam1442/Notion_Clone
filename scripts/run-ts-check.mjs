// Usage: node scripts/run-ts-check.mjs scripts/diag-tags-check.ts
// Bundles a TypeScript self-check with esbuild (stubbing Vite `?worker` imports and CSS) and runs it with node.
import { build } from 'esbuild';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';

const entry = process.argv[2];
if (!entry) throw new Error('usage: node scripts/run-ts-check.mjs <entry.ts>');
const out = resolve(tmpdir(), `kk-check-${Date.now()}.mjs`);
await build({
  entryPoints: [entry], bundle: true, platform: 'node', format: 'esm', outfile: out, logLevel: 'error',
  alias: { '@': resolve('src') },
  plugins: [{ name: 'stub', setup(b) {
    b.onResolve({ filter: /\?(worker|url|raw)/ }, (a) => ({ path: a.path, namespace: 'stub' }));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'export default class {}', loader: 'js' }));
  } }],
  external: ['monaco-editor', '*.css'],
});
process.exit(spawnSync(process.execPath, [out], { stdio: 'inherit' }).status ?? 1);
