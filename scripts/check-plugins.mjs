#!/usr/bin/env node
/**
 * Release gate for every plugin shipped in this repository (built-ins, registry samples, templates): valid manifest,
 * icon present and accepted by the sanitizer, README with real content, unique id, compatible `engines`.
 * It runs the application's own validators, bundled with esbuild, so the script cannot drift from the app.
 */
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const MIN_README_CHARS = 200;
/** Templates are validated the way `kplugin init` instantiates them. */
const PLACEHOLDERS = { __ID__: 'acme.sample', __NAME__: 'Sample', __PUBLISHER__: 'Acme', __DESCRIPTION__: 'Sample for Kekenik Code.', __LANG__: 'sample', __KEYWORD__: 'sample', __SNIPPET__: 'guard' };
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const appVersion = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;

const out = mkdtempSync(join(tmpdir(), 'check-plugins-'));
const bundle = join(out, 'validators.mjs');
await build({
  stdin: {
    contents: [
      "export { validateManifest, isCompatible } from './src/plugins/packaging/manifest';",
      "export { svgProblems, pngProblem } from './src/plugins/packaging/images';",
    ].join('\n'),
    resolveDir: root,
    loader: 'ts',
  },
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile: bundle,
  tsconfig: join(root, 'tsconfig.json'),
  logLevel: 'warning',
});
const { validateManifest, isCompatible, svgProblems, pngProblem } = await import(pathToFileURL(bundle).href);
rmSync(out, { recursive: true, force: true });

const groups = [
  { dir: 'src/plugins/builtin', builtin: true },
  { dir: 'registry/samples', builtin: false },
  { dir: 'templates/plugins', builtin: false, placeholders: PLACEHOLDERS },
];
const problems = [];
const seen = new Map();
let count = 0;

for (const group of groups) {
  for (const entry of readdirSync(join(root, group.dir), { withFileTypes: true })) {
    const folder = join(root, group.dir, entry.name);
    if (!entry.isDirectory() || !existsSync(join(folder, 'plugin.json'))) continue;
    const label = `${group.dir}/${entry.name}`;
    const fail = (message) => problems.push(`${label}: ${message}`);
    count++;
    const text = (path) => Object.entries(group.placeholders ?? {}).reduce((t, [key, value]) => t.replaceAll(key, value), readFileSync(path, 'utf8'));

    const result = validateManifest(JSON.parse(text(join(folder, 'plugin.json'))), { allowBuiltin: group.builtin });
    if (!result.ok || !result.manifest) {
      fail(result.errors.map((i) => `${i.path}: ${i.message}`).join('; '));
      continue;
    }
    const manifest = result.manifest;
    // Every template instantiates to the same placeholder id.
    if (!group.placeholders && seen.has(manifest.id)) fail(`id "${manifest.id}" is already used by ${seen.get(manifest.id)}`);
    seen.set(manifest.id, label);
    if (!isCompatible(manifest, appVersion)) fail(`engines.kekenik "${manifest.engines.kekenik}" does not include ${appVersion}`);

    const icon = join(folder, manifest.icon ?? 'icon.svg');
    if (!existsSync(icon)) fail(`icon "${manifest.icon}" is missing`);
    else if (icon.endsWith('.svg')) svgProblems(readFileSync(icon, 'utf8')).forEach((p) => fail(`icon: ${p}`));
    else {
      const problem = pngProblem(new Uint8Array(readFileSync(icon)));
      if (problem) fail(`icon: ${problem}`);
    }

    const readme = join(folder, manifest.readme ?? 'README.md');
    const length = existsSync(readme) ? text(readme).trim().length : 0;
    if (length < MIN_README_CHARS) fail(`README needs at least ${MIN_README_CHARS} characters (has ${length})`);
  }
}

if (problems.length) {
  console.error(`check-plugins: ${problems.length} problem(s)\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log(`check-plugins: ${count} plugins OK`);
