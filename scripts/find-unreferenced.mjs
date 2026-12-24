#!/usr/bin/env node
// Lists source files under src/ that are not reachable (static or dynamic import) from the app entry point.
// Informational: a file listed here is either dead code or loaded by something this graph cannot see
// (Vite `?worker` queries, `import.meta.glob`, dev/demo pages) — review before deleting.
//   node scripts/find-unreferenced.mjs [entry=src/main.tsx]
import { build } from 'esbuild';
import { readdirSync } from 'node:fs';
import { join, relative, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const entry = process.argv[2] ?? 'src/main.tsx';

/** Anything that is not a project source file (packages, Vite queries, assets) is left out of the graph. */
const externalizeNonSource = {
  name: 'externalize-non-source',
  setup(b) {
    b.onResolve({ filter: /\?/ }, (args) => ({ path: args.path, external: true }));
    b.onResolve({ filter: /^[^./@]|^@[^/]+\/[^/]+/ }, (args) => {
      return args.path.startsWith('@/') ? undefined : { path: args.path, external: true };
    });
    b.onResolve({ filter: /\.(css|svg|png|woff2?|ttf|json\?raw)$/ }, (args) => ({ path: args.path, external: true }));
  },
};

const result = await build({
  entryPoints: [join(root, entry)],
  bundle: true,
  write: false,
  metafile: true,
  format: 'esm',
  platform: 'browser',
  logLevel: 'silent',
  jsx: 'automatic',
  alias: { '@': join(root, 'src') },
  resolveExtensions: ['.tsx', '.ts', '.jsx', '.js', '.mjs', '.json'],
  plugins: [externalizeNonSource],
});

const reachable = new Set(Object.keys(result.metafile.inputs).map((file) => file.replace(/\\/g, '/')));

function walk(directory, found = []) {
  for (const item of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, item.name);
    if (item.isDirectory()) {
      walk(path, found);
    } else if (/\.(ts|tsx)$/.test(item.name) && !/\.(test|d)\.ts$/.test(item.name)) {
      found.push(relative(root, path).replace(/\\/g, '/'));
    }
  }
  return found;
}

const unreferenced = walk(join(root, 'src')).filter((file) => !reachable.has(file)).sort();
console.log(`${reachable.size} reachable modules, ${unreferenced.length} unreferenced from ${entry}:`);
for (const file of unreferenced) {
  console.log(`  ${file}`);
}
