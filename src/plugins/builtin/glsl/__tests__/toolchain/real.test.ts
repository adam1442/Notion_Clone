// The service code against REAL binaries: glslang from `tools-cache/` (CI fetches it) or `KK_SHADER_TOOLS` (a folder
// holding glslang, spirv-* and spirv-cross). Skipped when a tool is absent.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FileSystemService, ProcessService } from '@/platform/types';
import { buildPreview } from '../../preview/source';
import { rowsFromSpirvCross } from '../../toolchain/reflection';
import { ToolRunner } from '../../toolchain/run';
import * as spirv from '../../toolchain/spirv';
import { TOOL_IDS } from '../../toolchain/types';
import type { ToolId, ToolMap } from '../../toolchain/types';
import { compileShader } from '../../toolchain/validate';
import type { CompileContext, ValidationSettings } from '../../toolchain/validate';

const folders = [process.env.KK_SHADER_TOOLS, path.resolve('tools-cache/bin'), path.resolve('tools-cache')].filter((f): f is string => Boolean(f));
const find = (names: string[]): string | undefined => folders.flatMap((f) => names.map((n) => path.join(f, n))).find((p) => existsSync(p));
const tools: ToolMap = {};
for (const id of TOOL_IDS) {
  const found = find(id === 'glslang' ? ['glslang', 'glslangValidator'] : [id]);
  if (found) tools[id as ToolId] = { id, path: found, source: 'path', version: null };
}

const nodeProcess: ProcessService = {
  async spawn(o) {
    const child = spawn(o.command, o.args, { cwd: o.cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    await new Promise((resolve, reject) => child.once('spawn', resolve).once('error', reject));
    const chunks: { out: Buffer[]; err: Buffer[] } = { out: [], err: [] };
    child.stdout.on('data', (c: Buffer) => chunks.out.push(c));
    child.stderr.on('data', (c: Buffer) => chunks.err.push(c));
    const exited = new Promise<number | null>((r) => child.once('close', r));
    return {
      id: String(child.pid),
      write: async () => undefined,
      kill: async () => void child.kill(),
      onStdout: (cb) => (child.stdout.on('data', cb), () => undefined),
      onStderr: (cb) => (child.stderr.on('data', cb), () => undefined),
      onExit: () => () => undefined,
      exited,
    };
  },
  run: async () => ({ code: 1, stdout: '', stderr: '' }),
  which: async () => null,
};

const nodeFs = {
  readBytes: async (p: string) => new Uint8Array(await readFile(p)),
  writeBytes: (p: string, data: Uint8Array) => writeFile(p, data),
  mkdir: async (p: string) => void (await mkdir(p, { recursive: true })),
  remove: (p: string) => rm(p, { recursive: true, force: true }),
  stat: async (p: string) => {
    const s = await stat(p).catch(() => null);
    return s && { kind: s.isDirectory() ? 'dir' : 'file', size: s.size };
  },
} as unknown as FileSystemService;

const settings: ValidationSettings = { includeDirs: [], defines: ['SCALE=2.0'], spirvVal: true, timeoutMs: 20_000 };

describe.skipIf(!tools.glslang)('real Khronos tools', () => {
  let root = '';
  let ctx: CompileContext;
  let shader = '';
  const text = `#version 450
#extension GL_GOOGLE_include_directive : require
#include "تابع.glsl"
layout(location = 0) out vec4 color;
layout(set = 0, binding = 1) uniform U { vec4 tint; };
void main() {
  color = tint * twice(SCALE);
}
`;

  beforeAll(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'kk-'));
    const folder = path.join(root, 'پوشه من');
    await mkdir(folder);
    await writeFile(path.join(folder, 'تابع.glsl'), 'float twice(float v) { return v * 2.0; }\n');
    shader = path.join(folder, 'سایه.frag');
    ctx = { process: nodeProcess, fs: nodeFs, runner: new ToolRunner(() => nodeProcess), tools, tempDir: async () => path.join(root, 'tmp') };
  });
  afterAll(() => rm(root, { recursive: true, force: true }));

  const source = (content: string) => ({ path: shader, text: content, stage: 'fragment' as const });

  it('validates an unsaved buffer with an include in a Persian folder', async () => {
    const r = await compileShader(ctx, source(text), 'vk13', settings);
    expect(r).toMatchObject({ ok: true, failure: null, diagnostics: [] });
  });

  it('places errors on the right UTF-16 column, in the file and in the include', async () => {
    const broken = text.replace('color = tint', '/* سلام */ color = nope');
    const r = await compileShader(ctx, source(broken), 'vk13', settings);
    const line = broken.split('\n')[6];
    expect(r.diagnostics[0]).toMatchObject({ severity: 'error', path: shader, line: 7, column: line.indexOf('nope') + 1 });
    const include = await compileShader(ctx, source(text.replace('tint * twice(SCALE)', 'tint * twice(SCALE) * missing')), 'opengl', settings);
    expect(include.diagnostics.some((d) => d.line === 7 && d.message.includes('missing'))).toBe(true);
  });

  it.each([
    ['ShaderToy', 'uniform float speed = 1.0;\nvoid mainImage(out vec4 f, in vec2 p) {\n  f = texture(iChannel0, p / iResolution.xy) * sin(iTime * speed) + iMouse + iDate + vec4(iChannelResolution[0], iFrame);\n}\n'],
    ['desktop 330', '#version 330 core\n#extension GL_ARB_separate_shader_objects : enable\nlayout(location = 0) in vec2 uv;\nin vec3 pos;\nuniform sampler2D tex;\nvoid main() {\n  gl_FragColor = texture2D(tex, uv) + vec4(pos, 1.0);\n}\n'],
    ['ES 3.00', '#version 300 es\nprecision mediump float;\nin vec2 vUv;\nlayout(location = 0) out vec4 color;\nvoid main() {\n  color = vec4(vUv, 0.0, 1.0);\n}\n'],
  ])('generates a %s preview program that glslang accepts as GLSL ES 3.00', async (_name, shaderText) => {
    const built = buildPreview(shaderText, 'fragment');
    if (!built.ok) throw new Error(built.reasons.join());
    const vert = path.join(root, 'p.vert');
    const frag = path.join(root, 'p.frag');
    await writeFile(vert, built.vertex);
    await writeFile(frag, built.fragment);
    // Linking checks that the generated vertex shader matches the fragment inputs.
    const r = await ctx.runner.run({ command: tools.glslang!.path, args: ['-l', vert, frag] });
    expect(`${r.stdout}${r.stderr}`).not.toContain('ERROR');
    expect(r.code).toBe(0);
  });

  it('compiles, disassembles with a line map, optimises, cross-compiles and reflects', async ({ skip }) => {
    const spv = path.join(root, 'a.spv');
    const r = await compileShader(ctx, source(text), 'vk13', settings, { spvOut: spv, debug: true });
    expect(r.diagnostics).toEqual([]);
    expect((await stat(spv)).size).toBeGreaterThan(200);
    if (!tools['spirv-dis'] || !tools['spirv-val'] || !tools['spirv-opt']) return skip();
    expect(await spirv.validateSpv(ctx, spv, 'vk13')).toEqual({ ok: true, message: 'valid' });
    const map = spirv.lineMap(await spirv.disassemble(ctx, spv), 'input.frag');
    expect(map.toAssembly.has(7)).toBe(true);
    const optimised = await spirv.optimize(ctx, spv, '-Os', path.join(root, 'b.spv'));
    expect(optimised.after).toBeLessThan(optimised.before);
    if (!tools['spirv-cross']) return;
    for (const preset of spirv.CROSS_PRESETS) expect((await spirv.crossCompile(ctx, spv, preset.options)).length).toBeGreaterThan(50);
    expect(rowsFromSpirvCross(await spirv.reflectJson(ctx, spv)).some((row) => row.category === 'Uniform block')).toBe(true);
  });
});
