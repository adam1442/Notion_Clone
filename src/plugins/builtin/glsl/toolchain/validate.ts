// Validation of one buffer with glslang (or glslc). The process service cannot close stdin, so the buffer is written
// to a temporary file; the working directory is the shader's own folder, which keeps non-ASCII folder names out of
// the command line and lets `-I.` resolve `#include` next to the real file.
import { dirname, join, normalize } from '@/platform/path';
import type { ShaderStage } from '../engine/targets';
import { glslangArgs, glslcArgs, isVulkan, parseToolOutput, STAGE_FLAGS, utf16Column } from './glslang';
import type { TargetId, ToolDiagnostic } from './glslang';
import { failureOf } from './run';
import type { ToolResult, ToolRunner } from './run';
import type { ToolMap, ToolServices } from './types';

export interface ValidationSettings {
  includeDirs: readonly string[];
  defines: readonly string[];
  spirvVal: boolean;
  timeoutMs: number;
}

export interface CompileContext extends ToolServices {
  runner: ToolRunner;
  tools: ToolMap;
  /** Folder for temporary files (under the app data directory). */
  tempDir(): Promise<string>;
}

export interface SourceFile {
  path: string;
  text: string;
  stage: ShaderStage;
}

export interface FileDiagnostic {
  severity: ToolDiagnostic['severity'];
  /** Absolute path; the shader itself or one of its includes. */
  path: string;
  line: number;
  column: number;
  endColumn: number;
  message: string;
}

export interface CompileOutcome {
  ok: boolean;
  diagnostics: FileDiagnostic[];
  /** Why there is no verdict (no tool, timeout, cancelled, not startable). */
  failure: string | null;
  cancelled: boolean;
  output: string;
}

let sequence = 0;

/** Creates a private temp folder, runs `use`, removes the folder. */
export async function withTempDir<T>(ctx: CompileContext, use: (dir: string) => Promise<T>): Promise<T> {
  const dir = join(await ctx.tempDir(), `${Date.now().toString(36)}-${(sequence++).toString(36)}`);
  await ctx.fs.mkdir(dir, true);
  try {
    return await use(dir);
  } finally {
    await ctx.fs.remove(dir, { recursive: true }).catch(() => undefined);
  }
}

/** Turns tool messages into editor positions. `texts` maps absolute paths to their content. */
export function locate(found: readonly ToolDiagnostic[], source: SourceFile, input: string, texts: ReadonlyMap<string, string>): FileDiagnostic[] {
  const inputName = input.slice(input.lastIndexOf('/') + 1);
  return found.map((d): FileDiagnostic => {
    const printed = d.file === null ? null : d.file.replace(/\\/g, '/');
    let path = source.path;
    if (printed !== null && !/^\d+$/.test(printed) && printed !== input && !printed.endsWith(`/${inputName}`) && printed !== inputName) {
      path = /^([A-Za-z]:|\/)/.test(printed) ? normalize(printed) : normalize(join(dirname(source.path), printed.replace(/^\.\//, '')));
    }
    const text = (path === source.path ? source.text : texts.get(path))?.split(/\r?\n/)[d.line - 1];
    let column = 1;
    let endColumn = text === undefined ? 1000 : text.length + 1;
    if (d.column > 0 && text !== undefined) {
      column = utf16Column(text, d.column);
      if (d.token && text.startsWith(d.token, column - 1)) endColumn = column + d.token.length;
    }
    const message = d.token ? `'${d.token}': ${d.message}` : d.message;
    return { severity: d.severity, path, line: Math.max(1, d.line), column, endColumn: Math.max(endColumn, column + 1), message };
  });
}

export async function compileShader(
  ctx: CompileContext,
  source: SourceFile,
  target: TargetId,
  settings: ValidationSettings,
  o: { spvOut?: string; debug?: boolean; signal?: AbortSignal } = {},
): Promise<CompileOutcome> {
  const glslang = ctx.tools.glslang;
  const glslc = ctx.tools.glslc;
  const fail = (failure: string): CompileOutcome => ({ ok: false, diagnostics: [], failure, cancelled: false, output: '' });
  if (!glslang && !glslc) return fail('No compiler found. Install the Khronos shader tools or set a path in the GLSL settings.');
  if (!glslang && !isVulkan(target) && !o.spvOut) return fail('Validating for OpenGL needs glslang; glslc can only compile SPIR-V.');

  const extension = STAGE_FLAGS[source.stage];
  if (!extension) return fail('The shader stage is unknown. Name the file *.vert, *.frag, *.comp… or add #pragma shader_stage.');

  return withTempDir(ctx, async (dir) => {
    const input = join(dir, `input.${extension}`);
    await ctx.fs.writeBytes(input, new TextEncoder().encode(source.text));
    // glslang needs an output file for Vulkan semantics; a check-only run writes it into the temp folder.
    const output = o.spvOut || isVulkan(target) ? join(dir, 'output.spv') : undefined;
    const request = { stage: source.stage, target, input, output, includeDirs: ['.', ...settings.includeDirs], defines: settings.defines, debug: o.debug, spirvVal: settings.spirvVal };
    const command = glslang?.path ?? glslc!.path;
    const args = glslang ? glslangArgs(request) : glslcArgs({ ...request, output: output ?? join(dir, 'output.spv') });
    const result: ToolResult = await ctx.runner.run({ command, args, cwd: dirname(source.path), sourcePath: source.path, timeoutMs: settings.timeoutMs, signal: o.signal });
    const failure = failureOf(glslang ? 'glslang' : 'glslc', result);
    const output_ = `${result.stdout}${result.stderr}`.split(input).join(source.path);
    const found = parseToolOutput(`${result.stdout}\n${result.stderr}`);
    const texts = new Map<string, string>();
    for (const d of locate(found, source, input, texts)) {
      if (d.path === source.path || texts.has(d.path)) continue;
      const bytes = await ctx.fs.readBytes(d.path).catch(() => null);
      if (bytes) texts.set(d.path, new TextDecoder().decode(bytes));
    }
    const diagnostics = locate(found, source, input, texts);
    // A crash or an unknown option must not read as "no problems".
    const silent = !failure && result.code !== 0 && !diagnostics.some((d) => d.severity === 'error');
    const ok = !failure && result.code === 0;
    if (ok && o.spvOut && output) await ctx.fs.writeBytes(o.spvOut, await ctx.fs.readBytes(output));
    return {
      ok,
      diagnostics,
      failure: failure ?? (silent ? `The compiler exited with code ${result.code} without a diagnostic: ${output_.trim().slice(0, 300)}` : null),
      cancelled: result.cancelled,
      output: output_,
    };
  });
}

export const MATRIX_TARGETS: readonly { id: TargetId; label: string }[] = [
  { id: 'gl460', label: 'OpenGL 4.6' },
  { id: 'es320', label: 'OpenGL ES 3.2' },
  { id: 'vk13', label: 'Vulkan 1.3' },
  { id: 'vk10', label: 'Vulkan 1.0' },
];

export interface MatrixRow {
  target: TargetId;
  label: string;
  ok: boolean;
  errors: number;
  warnings: number;
  first: string;
}

export async function compileMatrix(ctx: CompileContext, source: SourceFile, settings: ValidationSettings, signal?: AbortSignal): Promise<MatrixRow[]> {
  return Promise.all(
    MATRIX_TARGETS.map(async ({ id, label }) => {
      const r = await compileShader(ctx, source, id, settings, { signal });
      const errors = r.diagnostics.filter((d) => d.severity === 'error');
      return {
        target: id,
        label,
        ok: r.ok,
        errors: errors.length,
        warnings: r.diagnostics.filter((d) => d.severity === 'warning').length,
        first: r.failure ?? (errors[0] ? `${errors[0].line}: ${errors[0].message}` : ''),
      };
    }),
  );
}

interface Comparable {
  line: number;
  severity: 'error' | 'warning' | 'info';
  message: string;
}

const words = (message: string): Set<string> => new Set(message.toLowerCase().match(/[a-z_]\w+/g) ?? []);
const quoted = (message: string): string[] => [...message.matchAll(/'([^']+)'/g)].map((m) => m[1]);

/** Same line and about the same thing: a shared quoted name, or half of the shorter message's words. */
export function similar(a: Comparable, b: Comparable): boolean {
  if (a.line !== b.line) return false;
  const names = quoted(a.message);
  if (quoted(b.message).some((n) => names.includes(n))) return true;
  const x = words(a.message);
  const y = words(b.message);
  const shared = [...x].filter((w) => y.has(w)).length;
  return shared > 0 && shared >= Math.min(x.size, y.size) / 2;
}

/** One marker per problem: the external tool wins for errors, the built-in engine otherwise. */
export function dedupe<B extends Comparable, E extends Comparable>(builtin: readonly B[], external: readonly E[]): { builtin: B[]; external: E[] } {
  const keptBuiltin = builtin.filter((b) => !external.some((e) => e.severity === 'error' && similar(b, e)));
  return { builtin: keptBuiltin, external: external.filter((e) => !keptBuiltin.some((b) => similar(b, e))) };
}
