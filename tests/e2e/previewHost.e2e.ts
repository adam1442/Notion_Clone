/**
 * Real `dotnet build` output + the real editor request builder + the real preview host over its stdio protocol.
 * Needs: `dotnet build tests/fixtures/WpfPreviewFixture/App` and KK_PREVIEW_HOST=<XamlPreviewHost.exe>.
 */
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync, rmSync, statSync, utimesSync, readdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { RenderRequest } from '../../src/features/xaml/preview/protocol';

const host = process.env.KK_PREVIEW_HOST ?? '';
const slash = (p: string): string => p.replace(/\\/g, '/');
const fixture = slash(path.resolve('tests/fixtures/WpfPreviewFixture'));
const appDir = `${fixture}/App`;
const libDir = `${fixture}/Lib`;
const settings = { load: true };

const projects = {
  [`${appDir}/Fixture.App.csproj`]: { assemblyName: 'Fixture.App', name: 'Fixture.App', projectRefs: ['..\\Lib\\Fixture.Lib.csproj'], properties: { OutputType: 'WinExe' } },
  [`${libDir}/Fixture.Lib.csproj`]: { assemblyName: 'Fixture.Lib', name: 'Fixture.Lib', projectRefs: [], properties: {} },
};
let referencers = true;

vi.mock('@/app/services', () => ({
  platform: () => ({
    fs: {
      stat: async (p: string) => { try { return { mtimeMs: statSync(p).mtimeMs }; } catch { return null; } },
      readDir: async (dir: string) => readdirSync(dir, { withFileTypes: true }).map((e) => ({ name: e.name, path: `${dir}/${e.name}`, kind: e.isDirectory() ? 'dir' : 'file', mtimeMs: statSync(`${dir}/${e.name}`).mtimeMs })),
    },
    process: { run: async () => ({ code: 1, stdout: '', stderr: '' }) },
    system: { capabilities: { nativeFs: false } },
  }),
  platformReady: new Promise(() => undefined),
}));
vi.mock('@/features/xaml/preview/settings', () => ({ pvLoadAssemblies: () => settings.load, pvMaxSize: () => 4096, pvPromotion: () => true, pvThresholdKb: () => 192 }));
vi.mock('@/features/xaml/preview/trust', () => ({ isAssemblyTrusted: async () => true, confirmAssemblyTrust: async () => true }));
vi.mock('@/features/project/projectService', () => ({ projectService: { loadProject: async (p: string) => projects[p] } }));
vi.mock('@/features/project/projectStore', () => ({ useProjects: { getState: () => ({ refs: referencers ? Object.keys(projects).map((p) => ({ path: p })) : [] }) } }));
vi.mock('@/features/xaml/project/runtime/service', () => ({
  getRuntime: () => ({
    projectFor: (file: string) => {
      const app = file.startsWith(`${appDir}/`);
      const root = app ? appDir : libDir;
      const name = app ? 'Fixture.App' : 'Fixture.Lib';
      return {
        info: { path: `${root}/${name}.csproj`, root, assembly: name },
        res: { appFile: () => (app ? { path: `${appDir}/App.xaml` } : undefined), scanLive: () => ({ dicts: [] }) },
        env: () => ({ roots: [] }),
      };
    },
  }),
}));

const { buildRequest } = await import('../../src/features/xaml/preview/requestBuilder');

interface Reply { ok: boolean; warnings?: string[]; error?: { message: string; detail?: string }; elements?: { type: string; w: number; h: number }[] }

/** One host process per call: a loaded assembly cannot be unloaded, so scenarios must not share a process. */
function render(req: RenderRequest): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const child = spawn(host, [], { stdio: ['pipe', 'pipe', 'pipe'] });
    let out = Buffer.alloc(0);
    let err = '';
    child.stderr.on('data', (d: Buffer) => (err += d.toString()));
    child.stdout.on('data', (d: Buffer) => {
      out = Buffer.concat([out, d]);
      const head = out.indexOf('\r\n\r\n');
      if (head < 0) return;
      const length = Number(/Content-Length: (\d+)/i.exec(out.subarray(0, head).toString())?.[1]);
      if (out.length < head + 4 + length) return;
      const reply = JSON.parse(out.subarray(head + 4, head + 4 + length).toString('utf8')) as Reply;
      console.log(JSON.stringify({ ok: reply.ok, warnings: reply.warnings, error: reply.error }), err);
      child.stdin.end();
      resolve(reply);
    });
    child.on('error', reject);
    child.on('exit', (code) => reject(new Error(`host exited (${code}): ${err}`)));
    const body = Buffer.from(JSON.stringify({ type: 'render', id: 1, ...req, options: { ...req.options, timeoutMs: 60_000 } }));
    child.stdin.write(`Content-Length: ${body.length}\r\n\r\n`);
    child.stdin.write(body);
  });
}

const request = async (file: string): Promise<RenderRequest> =>
  (await buildRequest(file, readFileSync(file, 'utf8'), { dpi: 100, background: 'transparent' }, { askTrust: false })).req;

const BAD = /placeholder|could not load|missing assembly|lives in assembly|not loaded|not available|not found|unresolved|removed|fail/i;
const clean = (r: Reply): void => {
  expect(r.error).toBeFalsy();
  expect(r.ok).toBe(true);
  expect((r.warnings ?? []).filter((w) => BAD.test(w))).toEqual([]);
};
const rendersControls = (r: Reply): void => {
  clean(r);
  expect(r.elements?.find((e) => e.type === 'AreaHeader')?.h).toBe(40);
  // 120x30 exists only in Themes/Generic.xaml
  expect(r.elements?.find((e) => e.type === 'Badge')).toMatchObject({ w: 120, h: 30 });
};

const output = `${appDir}/bin/Debug/net10.0-windows`;

describe('preview host with a real build', () => {
  beforeAll(() => {
    expect(host, 'KK_PREVIEW_HOST').not.toBe('');
    const later = new Date(Date.now() + 60_000);
    utimesSync(`${output}/Fixture.App.exe`, later, later);
  });

  it('renders the UserControl and the custom control although the apphost is newer than the dll', async () => {
    expect(statSync(`${output}/Fixture.App.exe`).mtimeMs).toBeGreaterThan(statSync(`${output}/Fixture.App.dll`).mtimeMs);
    const req = await request(`${appDir}/MainWindow.xaml`);
    expect(req.assemblyPaths).toEqual([`${output}/Fixture.App.dll`]);
    rendersControls(await render(req));
  });

  it('falls back to the dll when a client sends the native apphost', async () => {
    const req = await request(`${appDir}/MainWindow.xaml`);
    rendersControls(await render({ ...req, assemblyPaths: [`${output}/Fixture.App.exe`] }));
  });

  it('loads the Fluent pack URI with assemblies off and states the real reason for placeholders', async () => {
    settings.load = false;
    try {
      const r = await render(await request(`${appDir}/MainWindow.xaml`));
      expect(r.ok).toBe(true);
      const all = (r.warnings ?? []).join('\n');
      expect(all).not.toMatch(/Fluent|enable loading/i);
      expect(all).toMatch(/placeholder \("Load project assemblies" is turned off\)/);
    } finally {
      settings.load = true;
    }
  });

  it('names the missing NuGet assembly of a library nobody references', async () => {
    referencers = false;
    try {
      const r = await render(await request(`${libDir}/Demo.xaml`));
      expect((r.warnings ?? []).join('\n')).toContain("Missing assembly 'CommunityToolkit.Mvvm'");
    } finally {
      referencers = true;
    }
  });

  it('takes library dependencies from the output of a referencing app', async () => {
    const req = await request(`${libDir}/Demo.xaml`);
    expect(req.assemblyDirs).toContain(output);
    const r = await render(req);
    clean(r);
    expect(r.elements?.some((e) => e.type === 'PackageCard')).toBe(true);
  });

  it('dumps the catalog of the project assembly', () => {
    const out = path.join(os.tmpdir(), `kk-catalog-${process.pid}.json`);
    const p = spawnSync(host, ['--dump-catalog', out, '--assembly', `${output}/Fixture.App.dll`], { encoding: 'utf8' });
    expect(p.status).toBe(0);
    const names = (JSON.parse(readFileSync(out, 'utf8')) as { types: { name: string }[] }).types.map((t) => t.name);
    expect(names).toEqual(expect.arrayContaining(['AreaHeader', 'Badge']));
    rmSync(out);
  });
});
