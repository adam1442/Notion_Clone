// Merges registry/plugins/<id>.json into registry/index.json (deterministic: sorted by id, generatedAt = newest publishedAt).
// Every entry is validated with the app's own parser (src/plugins/catalog/registry.ts). Usage:
//   node scripts/build-registry.mjs [--check]     (--check fails when index.json differs; used by CI)
import { build } from 'esbuild';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const dir = path.join(root, 'registry', 'plugins');
const target = path.join(root, 'registry', 'index.json');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kk-registry-'));
await build({ entryPoints: [path.join(root, 'src/plugins/catalog/registry.ts')], outfile: path.join(tmp, 'registry.mjs'), bundle: true, format: 'esm', platform: 'node', logLevel: 'error', alias: { '@': path.join(root, 'src') } });
const { parseRegistryPlugin } = await import(pathToFileURL(path.join(tmp, 'registry.mjs')).href);
fs.rmSync(tmp, { recursive: true, force: true });

const problems = [];
const entries = [];
const seen = new Set();
for (const file of fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort() : []) {
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
  } catch (e) {
    problems.push(`${file}: not valid JSON (${e.message})`);
    continue;
  }
  const { plugin, warnings } = parseRegistryPlugin(raw);
  problems.push(...warnings.map((w) => `${file}: ${w}`));
  if (!plugin) {
    problems.push(`${file}: rejected`);
    continue;
  }
  if (file !== `${plugin.id}.json`) problems.push(`${file}: the file must be named ${plugin.id}.json`);
  if (seen.has(plugin.id)) problems.push(`${file}: duplicate id ${plugin.id}`);
  seen.add(plugin.id);
  entries.push({ raw, plugin });
}
if (problems.length) {
  console.error(problems.map((p) => `  ✗ ${p}`).join('\n'));
  process.exit(1);
}
entries.sort((a, b) => a.plugin.id.localeCompare(b.plugin.id));
const newest = entries.reduce((m, e) => Math.max(m, ...e.plugin.versions.map((v) => v.publishedAt)), 0);
const index = { schema: 1, generatedAt: new Date(newest || 0).toISOString(), plugins: entries.map((e) => e.raw) };
const text = `${JSON.stringify(index, null, 2)}\n`;
if (process.argv.includes('--check')) {
  const current = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '';
  if (current !== text) {
    console.error('registry/index.json is out of date — run: node scripts/build-registry.mjs');
    process.exit(1);
  }
  console.log(`registry/index.json is up to date (${entries.length} plugins)`);
} else {
  fs.writeFileSync(target, text);
  console.log(`wrote registry/index.json (${entries.length} plugins)`);
}
