import { readFileSync } from 'node:fs';
import { strToU8, zipSync } from 'fflate';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { UpdaterService } from '@/platform/types';
import { sha256Hex } from '@/plugins/packaging/kplugin';
import { discoverTools, versionOf } from '../../toolchain/discovery';
import type { DiscoveryEnv } from '../../toolchain/discovery';
import { extractFiles, installPackage, PACKAGES, provisionedTools, uninstallPackage } from '../../toolchain/provision';
import type { InstallEnv, ToolPackage } from '../../toolchain/provision';
import { rowsFromSpirvCross } from '../../toolchain/reflection';
import { failureOf, ToolRunner } from '../../toolchain/run';
import { TYPE_DELAY_MS, ValidationScheduler } from '../../toolchain/scheduler';
import type { ValidatorMode } from '../../toolchain/scheduler';
import * as spirv from '../../toolchain/spirv';
import type { ToolMap } from '../../toolchain/types';
import { compileMatrix, compileShader, dedupe } from '../../toolchain/validate';
import type { CompileContext, ValidationSettings } from '../../toolchain/validate';
import { argAfter, FakeProcessService, memory, readText } from './fakes';

const fixture = (name: string): string => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const tick = (ms = 5): Promise<void> => new Promise((r) => setTimeout(r, ms));

afterEach(() => vi.useRealTimers());

describe('ToolRunner', () => {
  it('captures both streams and normalises line ends', async () => {
    const proc = new FakeProcessService(() => ({ stdout: 'a\r\nb', stderr: 'c', code: 3 }));
    const r = await new ToolRunner(() => proc).run({ command: 'x', args: ['--y'] });
    expect(r).toMatchObject({ code: 3, stdout: 'a\nb', stderr: 'c', truncated: false, error: null });
    expect(proc.calls[0]).toMatchObject({ killTreeOnExit: true, args: ['--y'] });
  });

  it('caps huge output', async () => {
    const proc = new FakeProcessService(() => ({ stdout: 'x'.repeat(5000) }));
    const r = await new ToolRunner(() => proc).run({ command: 'x', args: [], maxBytes: 100 });
    expect(r.stdout).toHaveLength(100);
    expect(r.truncated).toBe(true);
  });

  it('kills on timeout and on cancellation, even when no exit event follows', async () => {
    vi.useFakeTimers();
    const proc = new FakeProcessService(() => ({ hang: true, unkillable: true }));
    const runner = new ToolRunner(() => proc);
    const timed = runner.run({ command: 'x', args: [], timeoutMs: 1000 });
    await vi.advanceTimersByTimeAsync(4000);
    expect(failureOf('x', await timed)).toContain('in time');
    const abort = new AbortController();
    const cancelled = runner.run({ command: 'x', args: [], signal: abort.signal });
    await vi.advanceTimersByTimeAsync(1);
    abort.abort();
    await vi.advanceTimersByTimeAsync(3000);
    expect((await cancelled).cancelled).toBe(true);
    expect(proc.killed).toHaveLength(2);
  });

  it('runs at most two processes and drops cancelled queued runs', async () => {
    const proc = new FakeProcessService(() => ({ delayMs: 5 }));
    const runner = new ToolRunner(() => proc);
    const abort = new AbortController();
    const all = Array.from({ length: 5 }, (_, i) => runner.run({ command: String(i), args: [], signal: i === 4 ? abort.signal : undefined }));
    abort.abort();
    const results = await Promise.all(all);
    expect(proc.maxRunning).toBe(2);
    expect(results[4].cancelled).toBe(true);
    expect(proc.calls).toHaveLength(4);
  });

  it('reports a process that cannot start (for example Restricted Mode)', async () => {
    const proc = new FakeProcessService(() => {
      throw new Error('Running glslang requires a trusted workspace');
    });
    const r = await new ToolRunner(() => proc).run({ command: 'glslang', args: [] });
    expect(failureOf('glslang', r)).toContain('trusted workspace');
  });
});

const discovery = async (proc: FakeProcessService, files: Record<string, string>, patch: Partial<DiscoveryEnv> = {}): Promise<DiscoveryEnv> => ({
  fs: await memory(files),
  process: proc,
  dataDir: async () => 'C:/app/data',
  settingPath: () => '',
  vulkanSdk: async () => null,
  windows: true,
  trusted: true,
  ...patch,
});

describe('discovery', () => {
  const version = (): { stdout: string } => ({ stdout: 'Glslang Version: 11:16.7.0\n' });

  it('prefers setting, then Vulkan SDK, then PATH', async () => {
    const proc = new FakeProcessService(version);
    proc.path = { glslang: 'C:/path/glslang.exe', 'spirv-val': 'C:/path/spirv-val.exe' };
    const env = await discovery(proc, { 'C:/mine/glslc.exe': 'x', 'C:/sdk/Bin/glslang.exe': 'x' }, { vulkanSdk: async () => 'C:\\sdk', settingPath: (id) => (id === 'glslc' ? 'C:\\mine\\glslc.exe' : '') });
    const found = await discoverTools(env, new ToolRunner(() => proc));
    const by = Object.fromEntries(found.map((s) => [s.id, s.info]));
    expect(by.glslc).toMatchObject({ source: 'setting', path: 'C:/mine/glslc.exe' });
    expect(by.glslang).toMatchObject({ source: 'vulkan-sdk', path: 'C:/sdk/Bin/glslang.exe', version: '16.7.0' });
    expect(by['spirv-val']).toMatchObject({ source: 'path' });
    expect(by['spirv-cross']).toBeNull();
  });

  it('reports a wrong configured path instead of falling back, and runs nothing when untrusted', async () => {
    const proc = new FakeProcessService(version);
    proc.path = { glslang: 'C:/path/glslang.exe' };
    const bad = await discoverTools(await discovery(proc, {}, { settingPath: () => 'C:/nope.exe' }), new ToolRunner(() => proc));
    expect(bad[0]).toMatchObject({ info: null, problem: expect.stringContaining('does not exist') });
    proc.calls.length = 0;
    const untrusted = await discoverTools(await discovery(proc, {}, { trusted: false }), new ToolRunner(() => proc));
    expect(untrusted[0].info).toMatchObject({ version: null });
    expect(proc.calls).toHaveLength(0);
  });

  it('reads version strings', () => {
    expect(versionOf('SPIRV-Tools v2026.5 2026.5, 0')).toBe('v2026.5');
    expect(versionOf('SPIRV-Tools 2026.5 2026.5, 0')).toBe('2026.5');
    expect(versionOf('shaderc v2025.3 v2025.3-1')).toBe('v2025.3');
  });
});

describe('provisioning', () => {
  const archive = zipSync({ 'install/bin/tool.exe': strToU8('MZ tool'), 'install/bin/lib.dll': strToU8('MZ lib'), 'install/other.txt': strToU8('no') });

  async function setup(patch: Partial<ToolPackage> = {}): Promise<{ env: InstallEnv; pkg: ToolPackage; fs: Awaited<ReturnType<typeof memory>> }> {
    const fs = await memory({ 'C:/app/data/keep': '' });
    const pkg: ToolPackage = { id: 'p', title: 'P', version: '1', url: 'https://example.invalid/p.zip', sha256: await sha256Hex(archive), size: archive.length, license: 'x', origin: 'x', tools: { 'spirv-val': 'install/bin/tool.exe' }, extra: ['install/bin/lib.dll'], ...patch };
    const updater: UpdaterService = {
      download: async (o) => {
        o.onProgress({ received: archive.length, total: archive.length });
        await fs.writeBytes(o.dest, archive);
        return { size: archive.length };
      },
      apply: async () => '',
    };
    return { env: { fs, updater, process: new FakeProcessService(), dataDir: async () => 'C:/app/data', packages: [pkg] }, pkg, fs };
  }

  it('pins real packages with HTTPS URLs, full SHA-256 and relative paths', () => {
    for (const p of PACKAGES) {
      expect(p.url).toMatch(/^https:\/\//);
      expect(p.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(p.size).toBeGreaterThan(1_000_000);
      for (const file of [...Object.values(p.tools), ...p.extra]) expect(file).not.toMatch(/^\/|\.\./);
    }
  });

  it('downloads, verifies, extracts only the listed files and cleans up', async () => {
    const { env, pkg, fs } = await setup();
    const phases: string[] = [];
    await installPackage(env, pkg, (p) => phases.push(p.phase));
    expect(phases).toEqual(['download', 'download', 'verify', 'extract', 'done']);
    expect((await provisionedTools(env)).tools['spirv-val']).toBe('C:/app/data/tools/shader-tools/p/1/install/bin/tool.exe');
    expect(await fs.stat('C:/app/data/tools/shader-tools/p/1/install/other.txt')).toBeNull();
    expect(await fs.stat('C:/app/data/cache/updates/shader-tools-p-1.zip')).toBeNull();
    await uninstallPackage(env, pkg);
    expect((await provisionedTools(env)).installed).toEqual([]);
  });

  it('rejects a wrong hash and leaves nothing behind', async () => {
    const { env, pkg, fs } = await setup({ sha256: '0'.repeat(64) });
    await expect(installPackage(env, pkg, () => undefined)).rejects.toThrow(/SHA-256 mismatch/);
    expect(await fs.stat('C:/app/data/tools/shader-tools/p/1')).toBeNull();
    expect(await fs.stat('C:/app/data/cache/updates/shader-tools-p-1.zip')).toBeNull();
  });

  it('refuses a tool that was modified after installation', async () => {
    const { env, pkg, fs } = await setup({ version: '2' });
    await installPackage(env, pkg, () => undefined);
    await fs.writeBytes('C:/app/data/tools/shader-tools/p/2/install/bin/tool.exe', strToU8('evil'));
    const r = await provisionedTools(env);
    expect(r.tools).toEqual({});
    expect(r.problems['spirv-val']).toContain('modified');
  });

  it('can be cancelled', async () => {
    const { env, pkg } = await setup();
    const abort = new AbortController();
    abort.abort();
    await expect(installPackage(env, pkg, () => undefined, abort.signal)).rejects.toThrow(/cancelled/);
  });

  it('refuses zip-slip and missing entries', async () => {
    await expect(extractFiles(zipSync({ '../evil.exe': strToU8('x') }), ['../evil.exe'])).rejects.toThrow(/rejected/);
    await expect(extractFiles(archive, ['install/bin/none.exe'])).rejects.toThrow(/does not contain/);
  });
});

const tool = (id: string): NonNullable<ToolMap['glslang']> => ({ id: id as 'glslang', path: `C:/tools/${id}.exe`, source: 'path', version: '1' });
const settings: ValidationSettings = { includeDirs: [], defines: [], spirvVal: true, timeoutMs: 1000 };
const source = { path: 'C:/پروژه من/سایه.frag', text: '#version 450\n#include "common.glsl"\nvoid main(){ /* سلام */ float x = yy; }\n', stage: 'fragment' as const };

async function context(proc: FakeProcessService, files: Record<string, string> = {}): Promise<CompileContext & { fs: Awaited<ReturnType<typeof memory>> }> {
  return {
    fs: await memory({ [source.path]: source.text, ...files }),
    process: proc,
    runner: new ToolRunner(() => proc),
    tools: { glslang: tool('glslang'), 'spirv-val': tool('spirv-val'), 'spirv-dis': tool('spirv-dis'), 'spirv-opt': tool('spirv-opt'), 'spirv-cross': tool('spirv-cross') },
    tempDir: async () => 'C:/app/data/cache/shader-tools',
  };
}

describe('compileShader', () => {
  it('validates the buffer from a temp file with the shader folder as working directory, then cleans up', async () => {
    let seen = '';
    const proc = new FakeProcessService(async (o) => {
      const input = o.args[o.args.length - 1];
      seen = await readText(ctx.fs, input);
      return { code: 2, stderr: `ERROR: ${input}:3:39: 'yy' : undeclared identifier \nERROR: ./common.glsl:1:1: 'q' : bad\nERROR: 2 compilation errors.  No code generated.\n` };
    });
    const ctx = await context(proc, { 'C:/پروژه من/common.glsl': 'q;\n' });
    const r = await compileShader(ctx, source, 'opengl', settings);
    expect(seen).toBe(source.text);
    expect(proc.calls[0].cwd).toBe('C:/پروژه من');
    expect(proc.calls[0].args).toContain('-I.');
    expect(proc.calls[0].args.join(' ')).not.toContain('سایه');
    const line = source.text.split('\n')[2];
    expect(r.diagnostics[0]).toMatchObject({ path: source.path, line: 3, column: line.indexOf('yy') + 1, endColumn: line.indexOf('yy') + 3 });
    expect(r.diagnostics[1]).toMatchObject({ path: 'C:/پروژه من/common.glsl', line: 1 });
    expect(r.ok).toBe(false);
    expect(r.failure).toBeNull();
    expect(await ctx.fs.readDir('C:/app/data/cache/shader-tools')).toEqual([]);
  });

  it('copies the SPIR-V out on success', async () => {
    const proc = new FakeProcessService(async (o) => {
      await ctx.fs.writeBytes(argAfter(o.args, '-o')!, strToU8('SPV'));
      return {};
    });
    const ctx = await context(proc);
    const r = await compileShader(ctx, source, 'vk13', settings, { spvOut: 'C:/پروژه من/سایه.frag.spv' });
    expect(r.ok).toBe(true);
    expect(await readText(ctx.fs, 'C:/پروژه من/سایه.frag.spv')).toBe('SPV');
  });

  it('never reads a crash, a timeout or a missing tool as success', async () => {
    const crash = await compileShader(await context(new FakeProcessService(() => ({ code: 139, stdout: 'partial' }))), source, 'opengl', settings);
    expect(crash).toMatchObject({ ok: false, failure: expect.stringContaining('139') });
    const slow = await compileShader(await context(new FakeProcessService(() => ({ hang: true }))), source, 'opengl', { ...settings, timeoutMs: 10 });
    expect(slow.failure).toContain('in time');
    const none = await context(new FakeProcessService());
    none.tools = {};
    expect((await compileShader(none, source, 'opengl', settings)).failure).toContain('No compiler');
    expect((await compileShader(await context(new FakeProcessService()), { ...source, stage: 'unknown' as never }, 'opengl', settings)).failure).toContain('stage');
  });

  it('can be cancelled mid-run', async () => {
    const proc = new FakeProcessService(() => ({ hang: true }));
    const abort = new AbortController();
    const running = compileShader(await context(proc), source, 'opengl', settings, { signal: abort.signal });
    await tick();
    abort.abort();
    expect((await running).cancelled).toBe(true);
    expect(proc.killed).toHaveLength(1);
  });

  it('builds the compile matrix', async () => {
    const proc = new FakeProcessService((o) => (o.args.includes('vulkan1.0') ? { code: 2, stderr: "ERROR: 0:3:1: 'a' : nope\n" } : {}));
    const rows = await compileMatrix(await context(proc), source, settings);
    expect(rows.map((r) => [r.target, r.ok, r.errors])).toEqual([['gl460', true, 0], ['es320', true, 0], ['vk13', true, 0], ['vk10', false, 1]]);
    expect(rows[3].first).toContain('nope');
  });
});

describe('dedupe', () => {
  const d = (line: number, severity: 'error' | 'warning', message: string) => ({ line, severity, message });
  it('keeps one marker per problem: external errors win, otherwise the built-in one', () => {
    const r = dedupe(
      [d(3, 'error', "Undeclared identifier 'yy'."), d(4, 'warning', "'a' is unused"), d(9, 'error', 'only built-in')],
      [d(3, 'error', "'yy': undeclared identifier"), d(4, 'warning', "'a': unused variable"), d(5, 'error', "'yy': undeclared identifier")],
    );
    expect(r.builtin.map((x) => x.line)).toEqual([4, 9]);
    expect(r.external.map((x) => x.line)).toEqual([3, 5]);
  });
});

describe('ValidationScheduler', () => {
  function make(mode: ValidatorMode) {
    const runs: { key: string; signal: AbortSignal }[] = [];
    const cleared: string[] = [];
    const scheduler = new ValidationScheduler({ mode: () => mode, clear: (k) => cleared.push(k), validate: async (key, signal) => void runs.push({ key, signal }) });
    return { scheduler, runs, cleared };
  }

  it('follows the mode, debounces typing, clears on edit and cancels on close', async () => {
    vi.useFakeTimers();
    const off = make('off');
    off.scheduler.opened('a');
    off.scheduler.saved('a');
    const save = make('onSave');
    save.scheduler.edited('a');
    const type = make('onType');
    for (let i = 0; i < 5; i++) type.scheduler.edited('a');
    await vi.advanceTimersByTimeAsync(TYPE_DELAY_MS);
    expect(off.runs).toHaveLength(0);
    expect(save.runs).toHaveLength(0);
    expect(save.cleared).toEqual(['a']);
    expect(type.runs).toHaveLength(1);
    save.scheduler.saved('a');
    save.scheduler.closed('a');
    await vi.advanceTimersByTimeAsync(10);
    expect(save.runs).toHaveLength(0);
  });
});

describe('SPIR-V operations', () => {
  const writes = (text: string, flag: string) => async (ctx: CompileContext, args: string[]) => {
    await ctx.fs.writeBytes(argAfter(args, flag)!, strToU8(text));
    return {};
  };

  it('disassembles, reflects and cross-compiles through output files', async () => {
    let ctx!: CompileContext;
    const proc = new FakeProcessService((o) => writes('; SPIR-V\r\n', o.args.includes('--output') ? '--output' : '-o')(ctx, o.args));
    ctx = await context(proc);
    expect(await spirv.disassemble(ctx, 'C:/x/a.spv')).toBe('; SPIR-V\n');
    await spirv.reflectJson(ctx, 'C:/x/a.spv');
    await spirv.crossCompile(ctx, 'C:/x/a.spv', { language: 'hlsl', version: 50 });
    expect(proc.calls[2].args).toEqual(expect.arrayContaining(['--hlsl', '--shader-model', '50']));
    expect(spirv.crossArgs({ language: 'essl', version: 310 }, 'i', 'o')).toEqual(['i', '--output', 'o', '--version', '310', '--es']);
    expect(spirv.crossArgs({ language: 'msl', version: 20100, vulkanSemantics: true }, 'i', 'o')).toContain('--vulkan-semantics');
    expect(spirv.cap('x'.repeat(20), 10)).toContain('truncated');
  });

  it('validates, optimises with sizes and explains failures', async () => {
    let ctx!: CompileContext;
    const proc = new FakeProcessService(async (o) => {
      if (o.command.includes('spirv-opt')) await ctx.fs.writeBytes(argAfter(o.args, '-o')!, strToU8('12'));
      return o.command.includes('spirv-val') ? { code: 1, stderr: 'error: line 0: Invalid SPIR-V magic number.\n' } : {};
    });
    ctx = await context(proc, { 'C:/x/a.spv': '12345678' });
    expect(await spirv.validateSpv(ctx, 'C:/x/a.spv', 'vk12')).toEqual({ ok: false, message: 'error: line 0: Invalid SPIR-V magic number.' });
    expect(await spirv.optimize(ctx, 'C:/x/a.spv', '-Os', 'C:/x/a.opt.spv')).toMatchObject({ before: 8, after: 2 });
    proc.handler = () => ({ code: 139 });
    await expect(spirv.disassemble(ctx, 'C:/x/a.spv')).rejects.toThrow(/139/);
    ctx.tools = {};
    await expect(spirv.disassemble(ctx, 'C:/x/a.spv')).rejects.toThrow(/not found/);
    expect(await spirv.validateSpv(ctx, 'C:/x/a.spv', 'vk12')).toBeNull();
  });

  it.each(['opline.spvasm', 'debugline.spvasm'])('maps source lines from recorded %s', (name) => {
    const map = spirv.lineMap(fixture(name), 'lines.frag');
    expect([...map.toAssembly.keys()].sort()).toEqual(expect.arrayContaining([4, 7, 8]));
    for (const [assembly, line] of map.toSource) expect(map.toAssembly.get(line)).toContain(assembly);
    expect(spirv.lineMap(fixture(name), 'other.glsl').toSource.size).toBe(0);
  });

  it('turns recorded spirv-cross reflection into rows', () => {
    const rows = rowsFromSpirvCross(fixture('reflect.json'));
    const row = (name: string) => rows.find((r) => r.name === name);
    expect(row('U')).toMatchObject({ category: 'Uniform block', layout: 'set=1 binding=2 48 bytes' });
    expect(row('U.a')).toMatchObject({ type: 'float[2]', layout: 'offset 16' });
    expect(row('pc')).toMatchObject({ category: 'Push constants' });
    expect(row('tex')).toMatchObject({ type: 'sampler2D', layout: 'set=0 binding=0' });
    expect(row('uv')).toMatchObject({ category: 'Input', layout: 'location=0' });
    expect(row('N')).toMatchObject({ category: 'Specialization constant', layout: 'constant_id=3 default 4' });
  });
});
