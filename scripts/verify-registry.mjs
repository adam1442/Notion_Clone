// Verifies every version referenced by registry/plugins/*.json: downloads the release asset (https only, ≤ 5 MiB),
// checks size + sha256 and opens the package with the app's hardened reader; id/version/kind/permissions/engines must equal
// the registry entry. NEVER executes plugin code. Usage: node scripts/verify-registry.mjs [--offline] [file.json …]
import { build } from 'esbuild';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const args = process.argv.slice(2);
const offline = args.includes('--offline');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kk-verify-'));
const bundle = async (entry, name) => {
  await build({ entryPoints: [path.join(root, entry)], outfile: path.join(tmp, name), bundle: true, format: 'esm', platform: 'node', logLevel: 'error', alias: { '@': path.join(root, 'src') } });
  return import(pathToFileURL(path.join(tmp, name)).href);
};
const { parseRegistryPlugin, MAX_PACKAGE_BYTES } = await bundle('src/plugins/catalog/registry.ts', 'registry.mjs');
const { readKPlugin } = await bundle('src/plugins/packaging/kplugin.ts', 'kplugin.mjs');

const dir = path.join(root, 'registry', 'plugins');
const files = (args.filter((a) => a.endsWith('.json')).length ? args.filter((a) => a.endsWith('.json')) : fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.json')) : []).map((f) => (path.isAbsolute(f) ? f : fs.existsSync(f) ? path.resolve(f) : path.join(dir, path.basename(f))));
const failures = [];
const same = (a, b) => a.length === b.length && a.every((x) => b.includes(x));

for (const file of files) {
  const label = path.basename(file);
  const { plugin, warnings } = parseRegistryPlugin(JSON.parse(fs.readFileSync(file, 'utf8')));
  if (!plugin) {
    failures.push(`${label}: ${warnings.join('; ')}`);
    continue;
  }
  failures.push(...warnings.map((w) => `${label}: ${w}`));
  if (offline) continue;
  for (const v of plugin.versions) {
    const where = `${plugin.id}@${v.version}`;
    try {
      const res = await fetch(v.url, { redirect: 'follow', headers: { 'User-Agent': 'kekenik-registry-ci' } });
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${v.url}`);
      const declared = Number(res.headers.get('content-length') ?? 0);
      if (declared > MAX_PACKAGE_BYTES) throw new Error(`asset is ${declared} bytes (> 5 MiB)`);
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (bytes.length > MAX_PACKAGE_BYTES) throw new Error('asset is larger than 5 MiB');
      if (bytes.length !== v.size) throw new Error(`size is ${bytes.length}, registry says ${v.size}`);
      const digest = crypto.createHash('sha256').update(bytes).digest('hex');
      if (digest !== v.sha256) throw new Error(`sha256 is ${digest}, registry says ${v.sha256}`);
      const { manifest } = await readKPlugin(bytes);
      const diffs = [];
      if (manifest.id !== plugin.id) diffs.push(`id ${manifest.id}`);
      if (manifest.version !== v.version) diffs.push(`version ${manifest.version}`);
      if (manifest.kind !== v.kind) diffs.push(`kind ${manifest.kind}`);
      if (!same(manifest.permissions, v.permissions)) diffs.push(`permissions [${manifest.permissions}]`);
      if (manifest.engines.kekenik !== v.engines.kekenik || manifest.engines.api !== v.engines.api) diffs.push('engines');
      if (diffs.length) throw new Error(`package manifest differs from the registry entry: ${diffs.join(', ')}`);
      console.log(`  ✓ ${where} (${bytes.length} B, sha256 ${digest.slice(0, 12)}…)`);
    } catch (e) {
      failures.push(`${where}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
}
fs.rmSync(tmp, { recursive: true, force: true });
if (failures.length) {
  console.error(failures.map((f) => `  ✗ ${f}`).join('\n'));
  process.exit(1);
}
console.log(`registry OK (${files.length} plugin file${files.length === 1 ? '' : 's'}${offline ? ', offline: schema only' : ''})`);
