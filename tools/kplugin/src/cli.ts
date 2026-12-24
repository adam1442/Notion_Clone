/**
 * kplugin — authoring CLI for Kekenik Code plugins.
 *
 *   kplugin init <dir> --template declarative-language|snippets|code-hello|code-language-server-lite [--id a.b] [--name "My Plugin"] [--publisher "Me"]
 *   kplugin validate [dir|file.kplugin]
 *   kplugin pack [dir] [--out <dir>]
 *   kplugin registry-entry [dir] [--url <https url of the released .kplugin>]
 *   kplugin dev [dir]
 *
 * This file is bundled by `scripts/build-kplugin-cli.mjs` into the single, dependency-free `tools/kplugin/kplugin.mjs`
 * (fflate and the app's own hardened `.kplugin` reader/validators are inlined), so `validate` applies EXACTLY the rules the IDE applies.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PackageError, readKPlugin, writeKPlugin, type KPluginContents } from '@/plugins/packaging/kplugin';

// Never shipped: dev tooling (`tools/` holds the scaffolded copy of this CLI), tests, CI, build output and dot-files.
const SKIP_DIRS = new Set(['node_modules', 'test', 'tests', 'dist', 'tools']);
const SKIP_FILES = /^(\..*|.*\.kplugin|.*\.log|Thumbs\.db)$/i;
const TEMPLATES = ['declarative-language', 'snippets', 'code-hello', 'code-language-server-lite'] as const;

class UsageError extends Error {}

export function collectFiles(dir: string): Record<string, Uint8Array> {
  const out: Record<string, Uint8Array> = {};
  const walk = (current: string, prefix: string): void => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name) && !entry.name.startsWith('.')) walk(path.join(current, entry.name), rel);
      } else if (entry.isFile() && !SKIP_FILES.test(entry.name)) {
        out[rel] = new Uint8Array(fs.readFileSync(path.join(current, entry.name)));
      }
    }
  };
  walk(dir, '');
  return out;
}

export interface PackResult {
  bytes: Uint8Array;
  contents: KPluginContents;
}

/** Packs a folder and re-reads it with the hardened reader, so a package that this returns is a package the IDE accepts. */
export async function packFolder(dir: string): Promise<PackResult> {
  if (!fs.existsSync(path.join(dir, 'plugin.json'))) throw new UsageError(`No plugin.json in ${path.resolve(dir)}`);
  const bytes = writeKPlugin(collectFiles(dir));
  try {
    return { bytes, contents: await readKPlugin(bytes) };
  } catch (e) {
    if (e instanceof PackageError) throw new Error(e.message);
    throw e;
  }
}

function parseArgs(argv: string[]): { positional: string[]; flags: Map<string, string> } {
  const positional: string[] = [];
  const flags = new Map<string, string>();
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a.startsWith('--')) {
      const eq = a.indexOf('=');
      if (eq > 0) flags.set(a.slice(2, eq), a.slice(eq + 1));
      else flags.set(a.slice(2), argv[i + 1] && !argv[i + 1]!.startsWith('--') ? argv[++i]! : 'true');
    } else positional.push(a);
  }
  return { positional, flags };
}

const sha256 = async (bytes: Uint8Array): Promise<string> =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as BufferSource)), (b) => b.toString(16).padStart(2, '0')).join('');

/* ------------------------------------------------------------------------------------------------ commands */

async function cmdValidate(target: string): Promise<void> {
  const isFile = fs.existsSync(target) && fs.statSync(target).isFile();
  let contents: KPluginContents;
  try {
    contents = isFile ? await readKPlugin(new Uint8Array(fs.readFileSync(target))) : (await packFolder(target)).contents;
  } catch (e) {
    throw new Error(`INVALID: ${e instanceof Error ? e.message : String(e)}`);
  }
  const m = contents.manifest;
  console.log(`OK  ${m.id} ${m.version}  (${m.kind}, ${contents.files.size} files)`);
  if (m.kind === 'code') console.log(`    permissions: ${m.permissions.join(', ') || '(none)'} — users must enable “Allow code plugins” and consent`);
  for (const w of contents.warnings) console.log(`WARN ${w.path}: ${w.message}`);
}

async function cmdPack(dir: string, outDir: string): Promise<string> {
  const { bytes, contents } = await packFolder(dir);
  fs.mkdirSync(outDir, { recursive: true });
  const file = path.join(outDir, `${contents.manifest.id}-${contents.manifest.version}.kplugin`);
  fs.writeFileSync(file, bytes);
  console.log(`wrote ${file}`);
  console.log(`size   ${bytes.length}`);
  console.log(`sha256 ${contents.sha256}`);
  return file;
}

async function cmdRegistryEntry(dir: string, urlFlag: string | undefined): Promise<void> {
  const { bytes, contents } = await packFolder(dir);
  const m = contents.manifest;
  const github = /^https:\/\/github\.com\/([^/]+\/[^/]+?)(?:\.git)?\/?$/.exec(m.repository ?? '');
  const url = urlFlag ?? (github ? `https://github.com/${github[1]}/releases/download/v${m.version}/${m.id}-${m.version}.kplugin` : undefined);
  if (!url) throw new UsageError('Pass --url <https URL of the released .kplugin> (or set "repository" to a github.com URL in plugin.json)');
  const icon = contents.files.get(m.icon);
  const entry = {
    id: m.id,
    displayName: m.displayName,
    publisher: { name: m.publisher, id: m.publisher.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), verified: false },
    description: m.description,
    categories: m.categories,
    keywords: m.keywords,
    ...(m.license ? { license: m.license } : {}),
    ...(m.repository ? { repository: m.repository } : {}),
    ...(m.homepage ? { homepage: m.homepage } : {}),
    ...(icon && /\.svg$/i.test(m.icon) && icon.length <= 40 * 1024 ? { icon: `data:image/svg+xml;base64,${Buffer.from(icon).toString('base64')}` } : {}),
    ...(github ? { readmeUrl: `https://raw.githubusercontent.com/${github[1]}/HEAD/${m.readme}` } : {}),
    latest: m.version,
    versions: [
      {
        version: m.version,
        engines: m.engines,
        kind: m.kind,
        permissions: m.permissions,
        url,
        sha256: await sha256(bytes),
        size: bytes.length,
        publishedAt: new Date().toISOString(),
      },
    ],
    ...(m.preview ? { preview: true } : {}),
    ...(m.recommendations.fileExtensions.length || m.recommendations.fileNames.length ? { recommendations: m.recommendations } : {}),
  };
  console.log(JSON.stringify(entry, null, 2));
}

const RELEASE_WORKFLOW = `name: release
# Push a tag such as v0.1.0: the workflow packs the plugin, creates a GitHub release with the .kplugin and prints the registry entry.
on:
  push:
    tags: ['v*']
permissions:
  contents: write
jobs:
  release:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
      - name: Validate and pack
        run: |
          node tools/kplugin.mjs validate .
          node tools/kplugin.mjs pack . --out dist
      - name: Checksum
        run: sha256sum dist/*.kplugin | tee dist/SHA256SUMS
      - name: Publish release
        env:
          GH_TOKEN: \${{ github.token }}
        run: gh release create "\${GITHUB_REF_NAME}" dist/*.kplugin dist/SHA256SUMS --generate-notes
      - name: Registry entry (copy into registry/plugins/<id>.json of the registry repository)
        run: node tools/kplugin.mjs registry-entry . --url "https://github.com/\${GITHUB_REPOSITORY}/releases/download/\${GITHUB_REF_NAME}/$(ls dist/*.kplugin | xargs -n1 basename)"
`;

function replaceAll(text: string, vars: Record<string, string>): string {
  return Object.entries(vars).reduce((acc, [k, v]) => acc.split(k).join(v), text);
}

function copyTemplate(from: string, to: string, vars: Record<string, string>): void {
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const target = path.join(to, replaceAll(entry.name, vars));
    if (entry.isDirectory()) copyTemplate(path.join(from, entry.name), target, vars);
    else fs.writeFileSync(target, replaceAll(fs.readFileSync(path.join(from, entry.name), 'utf8'), vars));
  }
}

function cmdInit(dir: string, flags: Map<string, string>): void {
  const template = flags.get('template') ?? 'declarative-language';
  if (!(TEMPLATES as readonly string[]).includes(template)) throw new UsageError(`Unknown template “${template}”. Choose one of: ${TEMPLATES.join(', ')}`);
  if (fs.existsSync(dir) && fs.readdirSync(dir).length > 0) throw new UsageError(`${dir} already exists and is not empty`);
  const slug = path.basename(path.resolve(dir)).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'my-plugin';
  const publisher = flags.get('publisher') ?? 'My Publisher';
  const publisherSlug = publisher.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'me';
  const id = flags.get('id') ?? `${publisherSlug}.${slug}`;
  const name = flags.get('name') ?? slug.replace(/(^|-)([a-z])/g, (_m, sep: string, c: string) => `${sep ? ' ' : ''}${c.toUpperCase()}`);
  const vars = {
    __ID__: id,
    __NAME__: name,
    __PUBLISHER__: publisher,
    __DESCRIPTION__: flags.get('description') ?? `${name} for Kekenik Code.`,
    // Language ids and extensions are short (extension ≤ 20 chars incl. validation): keep it to 12.
    __LANG__: slug.replace(/[^a-z0-9]/g, '').slice(0, 12) || 'mylang',
    __KEYWORD__: slug,
    __SNIPPET__: 'guard',
  };
  const self = fileURLToPath(import.meta.url);
  const here = path.dirname(self);
  // Bundled (tools/kplugin/kplugin.mjs) and from source (tools/kplugin/src/cli.ts) sit at different depths.
  const root = [path.resolve(here, '..', '..', 'templates', 'plugins', template), path.resolve(here, '..', '..', '..', 'templates', 'plugins', template)].find((c) => fs.existsSync(c));
  if (!root) throw new Error(`Template folder “${template}” not found next to the CLI (run kplugin from the Kekenik Code repository)`);
  const bundle = self.endsWith('.mjs') ? self : path.resolve(here, '..', 'kplugin.mjs');
  copyTemplate(root, dir, vars);
  fs.mkdirSync(path.join(dir, '.github', 'workflows'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.github', 'workflows', 'release.yml'), RELEASE_WORKFLOW);
  fs.mkdirSync(path.join(dir, 'tools'), { recursive: true });
  fs.copyFileSync(bundle, path.join(dir, 'tools', 'kplugin.mjs')); // self-contained: the release workflow needs no install
  fs.mkdirSync(path.join(dir, 'test'), { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'test', 'validate.test.mjs'),
    "import { execFileSync } from 'node:child_process';\nimport test from 'node:test';\n\ntest('plugin validates', () => {\n  execFileSync(process.execPath, ['tools/kplugin.mjs', 'validate', '.'], { stdio: 'inherit' });\n});\n",
  );
  fs.writeFileSync(path.join(dir, '.gitignore'), 'dist/\nnode_modules/\n*.kplugin\n');
  console.log(`Created ${template} plugin “${id}” in ${path.resolve(dir)}`);
  console.log('Next:  cd ' + dir + '  &&  node tools/kplugin.mjs validate .  &&  node --test test/');
}

function cmdDev(dir: string): void {
  const abs = path.resolve(dir);
  console.log(`Load “${abs}” in Kekenik Code:
  1. Settings ▸ Plugins ▸ Settings: enable “Plugin developer mode” (code plugins also need “Allow code plugins”).
  2. Find Action (Ctrl+Shift+A) ▸ “Developer: Load Plugin from Folder…” ▸ select the folder above.
  3. Edit files: the plugin reloads automatically; errors show live in Settings ▸ Plugins ▸ <plugin> ▸ Runtime.
  Other commands: “Developer: Reload Plugin”, “Developer: Open Plugin Log”.`);
}

export async function main(argv: string[]): Promise<number> {
  const [command, ...rest] = argv;
  const { positional, flags } = parseArgs(rest);
  try {
    switch (command) {
      case 'init':
        if (!positional[0]) throw new UsageError('Usage: kplugin init <dir> --template <name>');
        cmdInit(positional[0], flags);
        return 0;
      case 'validate':
        await cmdValidate(positional[0] ?? '.');
        return 0;
      case 'pack':
        await cmdPack(positional[0] ?? '.', flags.get('out') ?? '.');
        return 0;
      case 'registry-entry':
        await cmdRegistryEntry(positional[0] ?? '.', flags.get('url'));
        return 0;
      case 'dev':
        cmdDev(positional[0] ?? '.');
        return 0;
      default:
        console.log('kplugin <init|validate|pack|registry-entry|dev> …   (see docs/plugins/AUTHORING.md)');
        return command ? 2 : 0;
    }
  } catch (e) {
    console.error(e instanceof Error ? e.message : String(e));
    return e instanceof UsageError ? 2 : 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  void main(process.argv.slice(2)).then((code) => process.exit(code));
}
