import * as esbuild from '/home/user/sandbox/node_modules/esbuild/lib/main.js';
await esbuild.build({ entryPoints: ['/tmp/t/smoke.mts'], bundle: true, platform: 'node', format: 'esm', outfile: '/tmp/t/smoke.mjs', logLevel: 'error', loader: { '.ttf': 'empty', '.css': 'empty' },
  alias: { '@': '/home/user/sandbox/src' },
  plugins: [{ name: 'shim', setup(b) { b.onResolve({ filter: /^@\/app\/services$/ }, () => ({ path: '/tmp/t/services.ts' })); b.onResolve({ filter: /^@\/state\/settings\.store$/ }, () => ({ path: '/tmp/t/settings.ts' })); } }] });
