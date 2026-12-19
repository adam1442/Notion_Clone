import { build } from 'esbuild';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
const out = resolve('/tmp', `kk-a27-${Date.now()}.mjs`);
await build({ entryPoints: ['scripts/agent27-checks.ts'], bundle: true, platform: 'node', format: 'esm', outfile: out, logLevel: 'error', alias: { '@': resolve('src') }, loader: { '.css': 'empty', '.ttf': 'empty', '.woff2': 'empty' },
  plugins: [{ name: 'stub', setup(b) { b.onResolve({ filter: /\?(worker|url|raw)/ }, (a) => ({ path: a.path, namespace: 'stub' })); b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'export default class {}', loader: 'js' })); } }], external: ['monaco-editor'], banner: { js: "import {createRequire} from 'module';const require=createRequire(import.meta.url);" } });
const r = spawnSync(process.execPath, [out], { stdio: 'inherit' });
process.exit(r.status ?? 1);
