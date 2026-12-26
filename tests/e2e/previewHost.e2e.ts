/**
 * Real `dotnet build` output + the real editor request builder + the real preview host over its stdio protocol.
 * Needs: `dotnet build tests/fixtures/WpfPreviewFixture/App` and KK_PREVIEW_HOST=<XamlPreviewHost.exe>.
 */
import { spawn, spawnSync } from 'node:child_process';
import { deflateSync } from 'node:zlib';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, readdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { WpfProject } from '../../src/features/xaml/project/core/project';
import type { RenderRequest, SourceSpan } from '../../src/features/xaml/preview/protocol';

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
vi.mock('@/features/editor/service/documents', () => ({ listDocs: () => [], getDocState: () => undefined }));

/** The real project index over the fixture's sources (what the IDE builds in the background). */
function load(root: string, assembly: string, refs: { root: string; assembly: string }[]): WpfProject {
  const p = new WpfProject({ path: `${root}/${assembly}.csproj`, root, assembly, rootNamespace: assembly, implicitUsings: true, packages: [] }, refs);
  const walk = (dir: string): void => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const f = `${dir}/${e.name}`;
      if (e.isDirectory()) { if (e.name !== 'bin' && e.name !== 'obj') walk(f); }
      else if (f.endsWith('.xaml')) p.setXaml(f, readFileSync(f, 'utf8'));
      else if (f.endsWith('.cs')) p.setCs(f, readFileSync(f, 'utf8'), '1');
    }
  };
  for (const r of p.roots) walk(r.root);
  p.ready = true;
  return p;
}
const loaded = new Map<string, WpfProject>();
vi.mock('@/features/xaml/project/runtime/service', () => ({
  getRuntime: () => ({
    projectFor: (file: string) => {
      const app = file.startsWith(`${appDir}/`);
      const key = app ? appDir : libDir;
      if (!loaded.has(key)) loaded.set(key, app ? load(appDir, 'Fixture.App', [{ root: libDir, assembly: 'Fixture.Lib' }]) : load(libDir, 'Fixture.Lib', []));
      return loaded.get(key);
    },
  }),
}));

const { buildRequest } = await import('../../src/features/xaml/preview/requestBuilder');

interface Element { uid: string; type: string; x: number; y: number; w: number; h: number }
interface Reply {
  ok: boolean; warnings?: string[]; error?: { message: string; detail?: string }; elements?: Element[];
  sourceMap?: SourceSpan[]; sourceFiles?: string[]; placeholders?: { name: string; reason: string }[];
  /** Uid chain of the optional hit test. */
  chain?: string[];
}

let stderrSeen = '';

/** One host process per call: a loaded assembly cannot be unloaded, so scenarios must not share a process. */
function render(req: RenderRequest, hit?: (r: Reply) => { x: number; y: number }): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const child = spawn(host, [], { stdio: ['pipe', 'pipe', 'pipe'] });
    let out = Buffer.alloc(0);
    let err = '';
    let rendered: Reply | null = null;
    const send = (message: object): void => {
      const body = Buffer.from(JSON.stringify(message));
      child.stdin.write(`Content-Length: ${body.length}\r\n\r\n`);
      child.stdin.write(body);
    };
    const done = (r: Reply): void => { child.stdin.end(); resolve(r); };
    child.stderr.on('data', (d: Buffer) => { err += d.toString(); stderrSeen += d.toString(); });
    child.stdout.on('data', (d: Buffer) => {
      out = Buffer.concat([out, d]);
      for (;;) {
        // stdout carries frames only: any stray byte of project code would make the editor drop the host.
        if (out.length >= 15 && out.subarray(0, 15).toString() !== 'Content-Length:') return reject(new Error(`garbage on stdout: ${out.subarray(0, 120).toString()}`));
        const head = out.indexOf('\r\n\r\n');
        if (head < 0) return;
        const length = Number(/Content-Length: (\d+)/i.exec(out.subarray(0, head).toString())?.[1]);
        if (out.length < head + 4 + length) return;
        const reply = JSON.parse(out.subarray(head + 4, head + 4 + length).toString('utf8')) as Reply;
        out = out.subarray(head + 4 + length);
        if (rendered) return done({ ...rendered, chain: reply.chain });
        console.log(JSON.stringify({ ok: reply.ok, warnings: reply.warnings, error: reply.error, placeholders: reply.placeholders }), err);
        if (!hit || !reply.ok) return done(reply);
        rendered = reply;
        send({ type: 'hitTest', id: 2, ...hit(reply) });
      }
    });
    child.on('error', reject);
    child.on('exit', (code) => reject(new Error(`host exited (${code}): ${err}`)));
    send({ type: 'render', id: 1, ...req, options: { ...req.options, timeoutMs: 60_000 } });
  });
}

/** One host that stays alive across messages (sessions, image files). */
function openHost(): { call(message: object): Promise<Reply>; close(): void } {
  const child = spawn(host, [], { stdio: ['pipe', 'pipe', 'ignore'] });
  let out = Buffer.alloc(0);
  let id = 100;
  const waiting = new Map<number, (r: Reply) => void>();
  child.stdout.on('data', (d: Buffer) => {
    out = Buffer.concat([out, d]);
    for (;;) {
      const head = out.indexOf('\r\n\r\n');
      if (head < 0) return;
      const length = Number(/Content-Length: (\d+)/i.exec(out.subarray(0, head).toString())?.[1]);
      if (out.length < head + 4 + length) return;
      const reply = JSON.parse(out.subarray(head + 4, head + 4 + length).toString('utf8')) as Reply & { id: number };
      out = out.subarray(head + 4 + length);
      waiting.get(reply.id)?.(reply);
    }
  });
  return {
    call: (message) => new Promise((resolve) => {
      const n = ++id;
      waiting.set(n, resolve);
      const body = Buffer.from(JSON.stringify({ ...message, id: n }));
      child.stdin.write(`Content-Length: ${body.length}\r\n\r\n`);
      child.stdin.write(body);
    }),
    close: () => void child.stdin.end(),
  };
}

/** A solid grey PNG (no pHYs chunk = 96 DPI, so pixels are DIPs). */
function png(w: number, h: number): Buffer {
  const crc = (b: Buffer): number => {
    let c = ~0;
    for (const v of b) {
      c ^= v;
      for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
    return ~c >>> 0;
  };
  const chunk = (type: string, data: Buffer): Buffer => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc(body), body.length + 4);
    return out;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // 8 bit greyscale
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.alloc((w + 1) * h))), chunk('IEND', Buffer.alloc(0))]);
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

  it('keeps the protocol intact when project code writes to and reads from the Console', async () => {
    stderrSeen = '';
    rendersControls(await render(await request(`${appDir}/MainWindow.xaml`)));
    // stderr is a separate pipe: it may arrive after the reply.
    await vi.waitFor(() => expect(stderrSeen).toContain('fixture: Badge loaded'));
  });

  it('falls back to the dll when a client sends the native apphost', async () => {
    const req = await request(`${appDir}/MainWindow.xaml`);
    rendersControls(await render({ ...req, assemblyPaths: [`${output}/Fixture.App.exe`] }));
  });

  const assembliesOff = async (file: string): Promise<RenderRequest> => {
    settings.load = false;
    try {
      const req = await request(file);
      expect(req.loadAssemblies).toBe(false);
      expect(req.assemblyPaths).toBeUndefined();
      return req;
    } finally {
      settings.load = true;
    }
  };

  it('renders the UserControl and the custom control from source with assembly loading off', async () => {
    const r = await render(await assembliesOff(`${appDir}/MainWindow.xaml`));
    rendersControls(r);
    expect(r.placeholders).toBeUndefined();
    const files = (r.sourceFiles ?? []).map((f) => slash(f).toLowerCase());
    for (const f of ['Views/AreaHeader.xaml', 'Themes/Generic.xaml']) expect(files).toContain(`${appDir}/${f}`.toLowerCase());
  });

  it('expands nested controls, templates and merged theme dictionaries; clicks select the usage', async () => {
    const doc = [
      '<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"',
      '        xmlns:ctrl="clr-namespace:Fixture.App.Controls" xmlns:views="clr-namespace:Fixture.App.Views" Width="400" Height="300">',
      '    <StackPanel>',
      '        <views:Card x:Name="card" Caption="ignored" Margin="4" HorizontalAlignment="Left"/>',
      '        <ctrl:Chip Content="Go" HorizontalAlignment="Left"/>',
      '        <ContentControl Content="x"><ContentControl.ContentTemplate><DataTemplate><views:AreaHeader/></DataTemplate></ContentControl.ContentTemplate></ContentControl>',
      '    </StackPanel>',
      '</Window>',
    ].join('\n');
    const req = await assembliesOff(`${appDir}/MainWindow.xaml`);
    const r = await render({ ...req, xamlText: doc }, () => ({ x: 14, y: 14 }));
    clean(r);
    expect(r.placeholders).toBeUndefined();
    const el = (type: string): Element | undefined => r.elements?.find((e) => e.type === type);
    expect(el('Card')).toMatchObject({ x: 4, y: 4, w: 200, h: 70 });
    expect(el('Chip')).toMatchObject({ w: 90, h: 20 });
    expect(el('AreaHeader')?.h).toBe(40);
    expect((r.warnings ?? []).join('\n')).toContain("'Caption' of Card is defined in project code");
    expect(r.chain?.[0]).toBe(el('Card')?.uid);
    expect(r.sourceMap?.find((s) => s.uid === r.chain?.[0])?.startLine).toBe(4);
  });

  it('uses the unsaved buffer of an open control', async () => {
    const req = await assembliesOff(`${appDir}/MainWindow.xaml`);
    const file = `${appDir}/Views/AreaHeader.xaml`;
    const r = await render({ ...req, sourceBuffers: [{ path: file, text: readFileSync(file, 'utf8').replace('Height="40"', 'Height="66"') }] });
    expect(r.elements?.find((e) => e.type === 'AreaHeader')?.h).toBe(66);
  });

  it('expands a control that is newer than the loaded build', async () => {
    const file = `${appDir}/Views/NotBuilt.xaml`;
    writeFileSync(file, '<UserControl xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml" x:Class="Fixture.App.Views.NotBuilt" Height="25"/>');
    loaded.clear();
    try {
      const req = await request(`${appDir}/MainWindow.xaml`);
      expect(req.loadAssemblies).toBe(true);
      const r = await render({ ...req, xamlText: req.xamlText!.replace('<views:AreaHeader/>', '<views:AreaHeader/><views:NotBuilt/>') });
      expect(r.elements?.find((e) => e.type === 'NotBuilt')?.h).toBe(25);
      expect(r.placeholders).toBeUndefined();
    } finally {
      rmSync(file);
      loaded.clear();
    }
  });

  it('drops references to another machine before WPF can open them', async () => {
    settings.load = false;
    const base = await request(`${appDir}/MainWindow.xaml`);
    settings.load = true;
    const xaml = [
      '<StackPanel xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation">',
      '  <StackPanel.Resources><ResourceDictionary><ResourceDictionary.MergedDictionaries><ResourceDictionary Source="//kk-unc.invalid/s/D.xaml"/></ResourceDictionary.MergedDictionaries></ResourceDictionary></StackPanel.Resources>',
      '  <Image Source="\\\\kk-unc.invalid\\s\\a.png"/>',
      '  <Image><Image.Source>file://kk-unc.invalid/s/b.png</Image.Source></Image>',
      '  <TextBlock FontFamily="file://kk-unc.invalid/s/#X" Text="// still here"/>',
      '</StackPanel>',
    ].join('\n');
    const r = await render({ ...base, xamlText: xaml });
    expect(r.error).toBeFalsy();
    expect(r.ok).toBe(true);
    expect((r.warnings ?? []).filter((w) => /network access is disabled/.test(w)).length).toBeGreaterThanOrEqual(4);
  });

  it('leaves no temp picture behind when the host exits', async () => {
    const tempDir = mkdtempSync(path.join(os.tmpdir(), 'kk-png-'));
    const base = await request(`${appDir}/MainWindow.xaml`);
    const r = await render({ ...base, options: { ...base.options, tempDir, pngInlineLimitKb: 0 } });
    expect((r as Reply & { pngPath?: string }).pngPath).toBeTruthy();
    await vi.waitFor(() => expect(readdirSync(tempDir)).toEqual([]), { timeout: 10_000 });
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('does not keep image files locked or show a stale picture between renders', async () => {
    const tmp = slash(mkdtempSync(path.join(os.tmpdir(), 'kk-img-')));
    const h = openHost();
    try {
      const file = `${tmp}/pic.png`;
      const xaml = '<StackPanel xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"><Image Source="pic.png" Stretch="None" HorizontalAlignment="Left"/></StackPanel>';
      const draw = () => h.call({ type: 'render', sessionId: 'img', xamlText: xaml, xamlPath: `${tmp}/V.xaml`, projectDir: tmp, loadAssemblies: false, trusted: false, width: 200, height: 200, dpi: 96, options: { timeoutMs: 60_000 } });
      writeFileSync(file, png(8, 8));
      expect((await draw()).elements?.find((e) => e.type === 'Image')).toMatchObject({ w: 8, h: 8 });
      // The user replaces the picture while the preview still shows it.
      writeFileSync(file, png(16, 24));
      expect((await draw()).elements?.find((e) => e.type === 'Image')).toMatchObject({ w: 16, h: 24 });
      await h.call({ type: 'closeSession', sessionId: 'img' });
      await vi.waitFor(() => rmSync(file), { timeout: 10_000, interval: 200 });
      // Many renders without pictures (lazy collections): the host keeps answering.
      for (let i = 0; i < 25; i++) expect((await h.call({ type: 'render', sessionId: 't', xamlText: `<TextBlock xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" Text="${i}"/>`, loadAssemblies: false, trusted: false, width: 800, height: 600, dpi: 96 })).ok).toBe(true);
    } finally {
      h.close();
      try { rmSync(tmp, { recursive: true, force: true }); } catch { /* the host is still exiting */ }
    }
  });

  it('stops at cycles and refuses files outside the project', async () => {
    const tmp = slash(mkdtempSync(path.join(os.tmpdir(), 'kk-cycle-')));
    try {
      mkdirSync(`${tmp}/project`);
      const uc = (body: string): string => `<UserControl xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:l="clr-namespace:T">${body}</UserControl>`;
      writeFileSync(`${tmp}/project/A.xaml`, uc('<l:B/>'));
      writeFileSync(`${tmp}/project/B.xaml`, uc('<l:A/>'));
      writeFileSync(`${tmp}/Outside.xaml`, uc('<TextBlock Text="secret"/>'));
      expect(existsSync(`${tmp}/Outside.xaml`)).toBe(true);
      const type = (name: string, file: string) => ({ type: `T.${name}`, assembly: 'T', kind: 'userControl' as const, file, root: `${tmp}/project` });
      const r = await render({
        xamlText: uc('<StackPanel><l:A/><l:Outside/></StackPanel>'), projectDir: `${tmp}/project`,
        sourceTypes: [type('A', `${tmp}/project/A.xaml`), type('B', `${tmp}/project/B.xaml`), type('Outside', `${tmp}/Outside.xaml`)],
      });
      expect(r.ok).toBe(true);
      expect(r.placeholders).toEqual(expect.arrayContaining([{ name: 'A', reason: 'cycle' }, { name: 'Outside', reason: 'unreadable' }]));
      expect((r.warnings ?? []).join('\n')).toContain('outside the project directories');
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('loads the Fluent pack URI with assemblies off and states the real reason for placeholders', async () => {
    const { sourceTypes: _unused, ...req } = await assembliesOff(`${appDir}/MainWindow.xaml`);
    const r = await render(req);
    expect(r.ok).toBe(true);
    const all = (r.warnings ?? []).join('\n');
    expect(all).not.toMatch(/Fluent|enable loading/i);
    expect(all).toMatch(/placeholder \("Load project assemblies" is turned off\)/);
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

  it('asks for a restart with the hint the editor re-renders on, once a loaded assembly is rebuilt', async () => {
    const req = await request(`${appDir}/MainWindow.xaml`);
    const dll = `${output}/Fixture.App.dll`;
    const child = spawn(host, [], { stdio: ['pipe', 'pipe', 'ignore'] });
    let out = Buffer.alloc(0);
    let next: (r: { restart?: boolean; hint?: string }) => void = () => undefined;
    child.stdout.on('data', (d: Buffer) => {
      out = Buffer.concat([out, d]);
      const head = out.indexOf('\r\n\r\n');
      if (head < 0) return;
      const length = Number(/Content-Length: (\d+)/i.exec(out.subarray(0, head).toString())?.[1]);
      if (out.length < head + 4 + length) return;
      const reply = JSON.parse(out.subarray(head + 4, head + 4 + length).toString('utf8')) as { restart?: boolean; hint?: string };
      out = out.subarray(head + 4 + length);
      next(reply);
    });
    const send = (id: number): Promise<{ restart?: boolean; hint?: string }> => new Promise((resolve) => {
      next = resolve;
      const body = Buffer.from(JSON.stringify({ type: 'render', id, ...req, options: { ...req.options, timeoutMs: 60_000 } }));
      child.stdin.write(`Content-Length: ${body.length}\r\n\r\n`);
      child.stdin.write(body);
    });
    try {
      expect((await send(1)).restart).toBeFalsy();
      const later = new Date(statSync(dll).mtimeMs + 5_000);
      utimesSync(dll, later, later); // what a rebuild does; the loaded copy is a shadow, so the file is not locked
      expect(await send(2)).toMatchObject({ restart: true, hint: 'restart: project assemblies changed' });
    } finally {
      child.stdin.end();
    }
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
