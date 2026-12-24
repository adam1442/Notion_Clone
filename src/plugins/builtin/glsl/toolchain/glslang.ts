// Command lines and output format of glslang (and glslc), checked against glslang 16.7.0 (`--help` and real output).
import type { ShaderStage } from '../engine/targets';

export type TargetId = 'opengl' | 'gl460' | 'es320' | 'vk10' | 'vk11' | 'vk12' | 'vk13';

export const isVulkan = (t: TargetId): boolean => t.startsWith('vk');
export const vulkanEnv = (t: TargetId): string => `vulkan1.${t.slice(-1)}`;

/** `-S` names of glslang; also used as file extension of the temporary input. */
export const STAGE_FLAGS: Record<ShaderStage, string | null> = {
  vertex: 'vert', fragment: 'frag', geometry: 'geom', tess_control: 'tesc', tess_evaluation: 'tese', compute: 'comp', mesh: 'mesh', task: 'task',
  raygen: 'rgen', intersection: 'rint', anyhit: 'rahit', closesthit: 'rchit', miss: 'rmiss', callable: 'rcall', unknown: null,
};

export interface CompileRequest {
  stage: ShaderStage;
  target: TargetId;
  input: string;
  /** SPIR-V output; omitted = check only (Vulkan targets still need one, the caller passes a temp file). */
  output?: string;
  includeDirs?: readonly string[];
  defines?: readonly string[];
  debug?: boolean;
  spirvVal?: boolean;
}

const DEFINE = /^[A-Za-z_]\w*(=[^\r\n]*)?$/;
/** Drops entries that are not `NAME` or `NAME=value` (they come from workspace settings). */
export const cleanDefines = (defines: readonly string[] = []): string[] => defines.map((d) => d.trim()).filter((d) => DEFINE.test(d));

export function glslangArgs(r: CompileRequest): string[] {
  const args = ['-l', '--error-column', '-S', STAGE_FLAGS[r.stage] ?? 'vert'];
  if (isVulkan(r.target)) args.push('-V', '--target-env', vulkanEnv(r.target));
  else if (r.output) args.push('-G');
  // Matrix targets override #version to ask "would this file be valid there?".
  if (r.target === 'gl460') args.push('--glsl-version', '460');
  if (r.target === 'es320') args.push('--glsl-version', '320es');
  if (r.debug && r.output) args.push('-gVS');
  if (r.spirvVal && r.output) args.push('--spirv-val');
  // Attached values: a directory beginning with "-" can never be read as an option.
  for (const dir of r.includeDirs ?? []) args.push(`-I${dir}`);
  for (const define of cleanDefines(r.defines)) args.push(`-D${define}`);
  if (r.output) args.push('-o', r.output);
  args.push(r.input);
  return args;
}

export function glslcArgs(r: CompileRequest & { output: string }): string[] {
  const names: Partial<Record<ShaderStage, string>> = { tess_control: 'tesscontrol', tess_evaluation: 'tesseval' };
  const stage = names[r.stage] ?? (/^(vertex|fragment|geometry|compute|mesh|task)$/.test(r.stage) ? r.stage : STAGE_FLAGS[r.stage]);
  const args = [`-fshader-stage=${stage}`, `--target-env=${isVulkan(r.target) ? vulkanEnv(r.target) : 'opengl4.5'}`];
  if (r.debug) args.push('-g');
  for (const dir of r.includeDirs ?? []) args.push('-I', dir);
  for (const define of cleanDefines(r.defines)) args.push(`-D${define}`);
  args.push('-o', r.output, r.input);
  return args;
}

export interface ToolDiagnostic {
  severity: 'error' | 'warning' | 'info';
  /** As printed by the tool; null = about the whole compilation (linking, #version…). */
  file: string | null;
  /** 1-based; 0 = no position. */
  line: number;
  /** 1-based column in BYTES (that is what glslang counts); 0 = unknown. */
  column: number;
  token: string;
  message: string;
}

const HEAD = /^(ERROR|WARNING|INFO): ?(.*)$/;
const LOCATED = /^(.*?):(\d+):(?:(\d+):)? (?:'([^']*)' : )?(.*)$/;
const LOWER = /^(?:(?:glslc|glslang\w*): )?(?:(.*?):(?:(\d+):)? )?(error|warning|fatal error): (?:line \d+: )?(.*)$/;
const NOISE = [/^\d+ compilation errors?\./, /^SPIR-V is not generated/, /^\d+ (errors?|warnings?)( and \d+ \w+)? generated/, /^SPIR-V Validation/];

/** Parses the combined stdout/stderr of glslang, glslc and spirv-val / spirv-as. */
export function parseToolOutput(text: string): ToolDiagnostic[] {
  const out: ToolDiagnostic[] = [];
  let open: ToolDiagnostic | null = null;
  const add = (d: ToolDiagnostic): void => {
    out.push(d);
    open = d;
  };
  for (const line of text.split(/\r?\n/)) {
    const head = HEAD.exec(line);
    if (head) {
      const severity = head[1].toLowerCase() as ToolDiagnostic['severity'];
      const body = head[2].trimEnd();
      if (NOISE.some((n) => n.test(body))) {
        open = null;
        continue;
      }
      const at = /^(Linking |#version)/.test(body) ? null : LOCATED.exec(body);
      if (at) add({ severity, file: at[1], line: Number(at[2]), column: Number(at[3] ?? 0), token: at[4] ?? '', message: at[5].trim() });
      else add({ severity, file: null, line: 0, column: 0, token: '', message: body });
      continue;
    }
    const lower = LOWER.exec(line);
    if (lower) {
      add({ severity: lower[3] === 'warning' ? 'warning' : 'error', file: lower[1] || null, line: Number(lower[2] ?? 0), column: 0, token: '', message: lower[4].trim() });
      continue;
    }
    if (!line.trim() || NOISE.some((n) => n.test(line))) {
      open = null;
      continue;
    }
    // Continuation lines: indented detail, or the list of extensions that would enable a feature.
    const previous = open as ToolDiagnostic | null;
    if (previous && (/^\s/.test(line) || /^GL_\w+$/.test(line.trim()))) previous.message += ` ${line.trim()}`;
    else open = null;
  }
  return out;
}

/** glslang counts columns in UTF-8 bytes; editors count UTF-16 units. */
export function utf16Column(lineText: string, byteColumn: number): number {
  let bytes = 1;
  let units = 1;
  for (const ch of lineText) {
    if (bytes >= byteColumn) break;
    const code = ch.codePointAt(0)!;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
    units += ch.length;
  }
  return units;
}
