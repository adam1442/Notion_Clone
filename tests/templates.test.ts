import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { main, packFolder } from '../tools/kplugin/src/cli';
import { readKPlugin } from '@/plugins/packaging/kplugin';
import { parseRegistryPlugin } from '@/plugins/catalog/registry';

/** `npm run test:templates` — every shipped template must scaffold, validate, pack and describe itself with the IDE's own validators. */
const TEMPLATES = ['declarative-language', 'snippets', 'code-hello', 'code-language-server-lite'];
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kk-templates-'));
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

async function run(...argv: string[]): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = [];
  const err: string[] = [];
  const log = vi.spyOn(console, 'log').mockImplementation((...a) => void out.push(a.join(' ')));
  const error = vi.spyOn(console, 'error').mockImplementation((...a) => void err.push(a.join(' ')));
  try {
    return { code: await main(argv), out: out.join('\n'), err: err.join('\n') };
  } finally {
    log.mockRestore();
    error.mockRestore();
  }
}

describe.each(TEMPLATES)('template %s', (template) => {
  const dir = path.join(tmp, `my-${template}`);
  it('init scaffolds a project with CI workflow, test and self-contained CLI copy', async () => {
    const r = await run('init', dir, '--template', template, '--publisher', 'Acme Labs', '--name', 'My Thing');
    expect(r.code).toBe(0);
    for (const f of ['plugin.json', 'icon.svg', 'README.md', '.github/workflows/release.yml', 'tools/kplugin.mjs', 'test/validate.test.mjs']) {
      expect(fs.existsSync(path.join(dir, f)), f).toBe(true);
    }
    const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'plugin.json'), 'utf8'));
    expect(manifest.id).toMatch(/^acme-labs\.my-/);
    expect(manifest.displayName).toBe('My Thing');
    expect(fs.readFileSync(path.join(dir, 'plugin.json'), 'utf8')).not.toContain('__');
  });

  it('validate passes and packs with the hardened reader', async () => {
    expect((await run('validate', dir)).code).toBe(0);
    const { bytes, contents } = await packFolder(dir);
    expect(bytes.length).toBeLessThan(50 * 1024);
    expect(Array.from(contents.files.keys())).not.toContain('tools/kplugin.mjs'); // workflow/test helpers are not shipped
    expect(Array.from(contents.files.keys()).some((f) => f.startsWith('test/') || f.startsWith('.github/'))).toBe(false);
  });

  it('pack writes <id>-<version>.kplugin and prints size + sha256', async () => {
    const out = path.join(tmp, `out-${template}`);
    const r = await run('pack', dir, '--out', out);
    expect(r.code).toBe(0);
    const files = fs.readdirSync(out);
    expect(files).toHaveLength(1);
    expect(files[0]).toMatch(/-0\.1\.0\.kplugin$/);
    expect(r.out).toMatch(/sha256 [0-9a-f]{64}/);
    await readKPlugin(new Uint8Array(fs.readFileSync(path.join(out, files[0]!))));
  });

  it('registry-entry emits an entry that the registry parser accepts and whose hash matches the package', async () => {
    const r = await run('registry-entry', dir, '--url', 'https://github.com/acme/my-thing/releases/download/v0.1.0/pkg.kplugin');
    expect(r.code).toBe(0);
    const { plugin, warnings } = parseRegistryPlugin(JSON.parse(r.out));
    expect(warnings).toEqual([]);
    expect(plugin?.versions[0]).toMatchObject({ version: '0.1.0' });
    expect(plugin?.versions[0]!.sha256).toBe((await packFolder(dir)).contents.sha256);
    expect(plugin?.icon?.startsWith('data:image/svg+xml')).toBe(true);
  });
});

describe('kplugin CLI behaviour', () => {
  it('init refuses non-empty folders and unknown templates', async () => {
    const dir = path.join(tmp, 'busy');
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, 'x'), '1');
    expect((await run('init', dir, '--template', 'snippets')).code).toBe(2);
    expect((await run('init', path.join(tmp, 'new'), '--template', 'nope')).err).toMatch(/Unknown template/);
  });
  it('validate reports a broken manifest with the offending field and exit code 1', async () => {
    const dir = path.join(tmp, 'broken');
    await run('init', dir, '--template', 'snippets');
    const m = JSON.parse(fs.readFileSync(path.join(dir, 'plugin.json'), 'utf8'));
    m.kind = 'wizardry';
    fs.writeFileSync(path.join(dir, 'plugin.json'), JSON.stringify(m));
    const r = await run('validate', dir);
    expect(r.code).toBe(1);
    expect(r.err).toMatch(/kind/);
  });
  it('validate also accepts a packed .kplugin and rejects garbage', async () => {
    const out = path.join(tmp, 'packed');
    await run('pack', path.join(tmp, 'my-snippets'), '--out', out);
    expect((await run('validate', path.join(out, fs.readdirSync(out)[0]!))).code).toBe(0);
    const junk = path.join(tmp, 'junk.kplugin');
    fs.writeFileSync(junk, 'not a zip');
    expect((await run('validate', junk)).code).toBe(1);
  });
  it('a folder without plugin.json is a usage error; registry-entry needs a URL without a github repository', async () => {
    const empty = path.join(tmp, 'empty');
    fs.mkdirSync(empty);
    expect((await run('pack', empty)).code).toBe(2);
    expect((await run('registry-entry', path.join(tmp, 'my-snippets'))).err).toMatch(/--url/);
  });
  it('code templates request only the permission they need', async () => {
    expect((await packFolder(path.join(tmp, 'my-code-hello'))).contents.manifest.permissions).toEqual(['editor.commands']);
    expect((await packFolder(path.join(tmp, 'my-code-language-server-lite'))).contents.manifest.permissions).toEqual(['editor.language']);
  });
  it('dev prints loading instructions; unknown commands print usage', async () => {
    expect((await run('dev', path.join(tmp, 'my-snippets'))).out).toMatch(/Load Plugin from Folder/);
    expect((await run('bogus')).code).toBe(2);
  });
});
