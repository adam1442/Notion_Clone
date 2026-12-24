// SPIR-V operations on a `.spv` file: validate, disassemble, optimise, cross-compile, reflect, and the source ⇄
// assembly line map. Flags checked against SPIRV-Tools 2026.5 and SPIRV-Cross 1.4.
import { dirname, join } from '@/platform/path';
import { isVulkan, parseToolOutput, vulkanEnv } from './glslang';
import type { TargetId } from './glslang';
import { failureOf } from './run';
import type { ToolResult } from './run';
import type { ToolId } from './types';
import { withTempDir } from './validate';
import type { CompileContext } from './validate';

/** Hard cap of text shown in an editor. */
export const MAX_TEXT = 5 * 1024 * 1024;

export class ToolError extends Error {
  constructor(message: string, readonly output = '') {
    super(message);
    this.name = 'ToolError';
  }
}

async function run(ctx: CompileContext, id: ToolId, args: string[], cwd: string, signal?: AbortSignal): Promise<ToolResult> {
  const tool = ctx.tools[id];
  if (!tool) throw new ToolError(`${id} was not found. Install the shader tools or set its path in the GLSL settings.`);
  const result = await ctx.runner.run({ command: tool.path, args, cwd, signal });
  const failure = failureOf(id, result);
  if (failure) throw new ToolError(failure);
  return result;
}

function mustSucceed(id: string, r: ToolResult): void {
  if (r.code === 0) return;
  const output = `${r.stderr}${r.stdout}`.trim();
  // spirv-val and friends crash on some corrupt input; say so instead of showing an empty message.
  const first = parseToolOutput(output)[0]?.message ?? output.split('\n')[0];
  throw new ToolError(first ? `${id}: ${first}` : `${id} failed with exit code ${r.code} (is the file really SPIR-V?)`, output);
}

export interface SpirvVerdict {
  ok: boolean;
  message: string;
}

/** Null when spirv-val is not available. */
export async function validateSpv(ctx: CompileContext, spv: string, target: TargetId, signal?: AbortSignal): Promise<SpirvVerdict | null> {
  if (!ctx.tools['spirv-val']) return null;
  const args = [...(isVulkan(target) ? ['--target-env', vulkanEnv(target)] : ['--target-env', 'opengl4.5']), spv];
  const r = await run(ctx, 'spirv-val', args, dirname(spv), signal);
  return { ok: r.code === 0, message: r.code === 0 ? 'valid' : `${r.stderr}${r.stdout}`.trim() || `exit code ${r.code}` };
}

export function cap(text: string, max = MAX_TEXT): string {
  return text.length <= max ? text : `${text.slice(0, max)}\n; … output truncated at ${max / 1024 / 1024} MB\n`;
}

async function outputFile(ctx: CompileContext, id: ToolId, args: (out: string) => string[], cwd: string, signal?: AbortSignal): Promise<string> {
  return withTempDir(ctx, async (dir) => {
    const out = join(dir, 'result.txt');
    mustSucceed(id, await run(ctx, id, args(out), cwd, signal));
    return cap(new TextDecoder().decode(await ctx.fs.readBytes(out)).replace(/\r\n/g, '\n'));
  });
}

export const disassemble = (ctx: CompileContext, spv: string, signal?: AbortSignal): Promise<string> => outputFile(ctx, 'spirv-dis', (out) => ['-o', out, spv], dirname(spv), signal);

export interface OptimizeResult {
  output: string;
  before: number;
  after: number;
}

export async function optimize(ctx: CompileContext, spv: string, level: '-O' | '-Os', output: string, signal?: AbortSignal): Promise<OptimizeResult> {
  mustSucceed('spirv-opt', await run(ctx, 'spirv-opt', [level, spv, '-o', output], dirname(spv), signal));
  const [a, b] = await Promise.all([ctx.fs.stat(spv), ctx.fs.stat(output)]);
  return { output, before: a?.size ?? 0, after: b?.size ?? 0 };
}

export async function assemble(ctx: CompileContext, spvasm: string, output: string, signal?: AbortSignal): Promise<void> {
  mustSucceed('spirv-as', await run(ctx, 'spirv-as', [spvasm, '-o', output], dirname(spvasm), signal));
}

export type CrossLanguage = 'glsl' | 'essl' | 'hlsl' | 'msl';

export interface CrossOptions {
  language: CrossLanguage;
  /** GLSL/ESSL `#version`, HLSL shader model ×10, or MSL version ×10000 (20100 = 2.1). */
  version: number;
  vulkanSemantics?: boolean;
}

export const CROSS_PRESETS: readonly { id: string; label: string; extension: string; options: CrossOptions }[] = [
  { id: 'glsl460', label: 'GLSL 4.60', extension: 'glsl', options: { language: 'glsl', version: 460 } },
  { id: 'glsl330', label: 'GLSL 3.30', extension: 'glsl', options: { language: 'glsl', version: 330 } },
  { id: 'vkglsl', label: 'Vulkan GLSL 4.50', extension: 'glsl', options: { language: 'glsl', version: 450, vulkanSemantics: true } },
  { id: 'essl310', label: 'GLSL ES 3.10', extension: 'glsl', options: { language: 'essl', version: 310 } },
  { id: 'essl300', label: 'GLSL ES 3.00', extension: 'glsl', options: { language: 'essl', version: 300 } },
  { id: 'hlsl50', label: 'HLSL (shader model 5.0)', extension: 'hlsl', options: { language: 'hlsl', version: 50 } },
  { id: 'hlsl60', label: 'HLSL (shader model 6.0)', extension: 'hlsl', options: { language: 'hlsl', version: 60 } },
  { id: 'msl21', label: 'Metal 2.1', extension: 'metal', options: { language: 'msl', version: 20100 } },
];

export function crossArgs(o: CrossOptions, spv: string, output: string): string[] {
  const args = [spv, '--output', output];
  if (o.language === 'hlsl') args.push('--hlsl', '--shader-model', String(o.version));
  else if (o.language === 'msl') args.push('--msl', '--msl-version', String(o.version));
  else args.push('--version', String(o.version), o.language === 'essl' ? '--es' : '--no-es');
  if (o.vulkanSemantics) args.push('--vulkan-semantics');
  return args;
}

export const crossCompile = (ctx: CompileContext, spv: string, options: CrossOptions, signal?: AbortSignal): Promise<string> =>
  outputFile(ctx, 'spirv-cross', (out) => crossArgs(options, spv, out), dirname(spv), signal);

export const reflectJson = (ctx: CompileContext, spv: string, signal?: AbortSignal): Promise<string> =>
  outputFile(ctx, 'spirv-cross', (out) => [spv, '--reflect', '--output', out], dirname(spv), signal);

export interface LineMap {
  /** Source line → assembly lines (1-based). */
  toAssembly: Map<number, number[]>;
  /** Assembly line → source line. */
  toSource: Map<number, number>;
}

const fileName = (path: string): string => path.replace(/\\\\?/g, '/').slice(path.replace(/\\\\?/g, '/').lastIndexOf('/') + 1);

/**
 * Reads `OpLine` (`-g`) and `DebugLine` (`-gVS`) instructions. A location applies to the following instructions until
 * the next location, `OpNoLine` or the end of the function. `sourceName` restricts the map to one file, so lines of
 * included files are not mistaken for lines of the shader.
 */
export function lineMap(assembly: string, sourceName?: string): LineMap {
  const toAssembly = new Map<number, number[]>();
  const toSource = new Map<number, number>();
  const strings = new Map<string, string>();
  const debugSources = new Map<string, string>();
  const constants = new Map<string, number>();
  let current = 0;
  const wanted = (file: string | undefined): boolean => !sourceName || file === undefined || fileName(file) === fileName(sourceName);
  assembly.split('\n').forEach((text, index) => {
    let m: RegExpExecArray | null;
    if ((m = /^\s*(%\w+) = OpString "(.*)"\s*$/.exec(text))) strings.set(m[1], m[2]);
    else if ((m = /^\s*(%\w+) = OpConstant %\w+ (\d+)\s*$/.exec(text))) constants.set(m[1], Number(m[2]));
    else if ((m = /^\s*%\w+ = OpExtInst %\w+ %\w+ DebugSource (%\w+)/.exec(text))) debugSources.set(text.trim().split(' ')[0], strings.get(m[1]) ?? '');
    else if ((m = /^\s*OpLine (%\w+) (\d+) \d+/.exec(text))) {
      current = wanted(strings.get(m[1])) ? Number(m[2]) : 0;
      return;
    } else if ((m = /OpExtInst %\w+ %\w+ DebugLine (%\w+) (%\w+)/.exec(text))) {
      current = wanted(debugSources.get(m[1])) ? (constants.get(m[2]) ?? 0) : 0;
      return;
    } else if (/^\s*(OpNoLine|OpFunctionEnd)\b|DebugNoLine/.test(text)) current = 0;
    if (current > 0) {
      const line = index + 1;
      toSource.set(line, current);
      const list = toAssembly.get(current);
      if (list) list.push(line);
      else toAssembly.set(current, [line]);
    }
  });
  return { toAssembly, toSource };
}
