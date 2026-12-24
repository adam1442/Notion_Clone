// Target presets and precedence. Order, strongest first:
//   1. directives in the file (`#version`, `#pragma shader_stage`) — applied by the engine itself,
//   2. the per-file entry of `.kekenik/shader-targets.json`,
//   3. the workspace default of that file,
//   4. the `glsl.defaultTarget` setting,
//   5. inferred (file name, content: stage, and Vulkan-only constructs).
import type { TargetChoice } from './protocol';

export interface TargetPreset {
  id: string;
  label: string;
  choice: TargetChoice;
}

const desktop = (version: number, label: string): TargetPreset => ({ id: `gl${version}`, label, choice: { api: 'opengl', version, profile: 'core' } });
const es = (version: number, label: string): TargetPreset => ({ id: `es${version}`, label, choice: { api: 'opengles', version, profile: 'es' } });
const vulkan = (env: string, spirv: NonNullable<TargetChoice['spirvVersion']>): TargetPreset => ({ id: `vulkan${env}`, label: `Vulkan ${env} (SPIR-V ${spirv})`, choice: { api: 'vulkan', version: 460, profile: 'core', spirvVersion: spirv } });

export const TARGET_PRESETS: readonly TargetPreset[] = [
  desktop(460, 'OpenGL 4.6 Core'),
  desktop(450, 'OpenGL 4.5 Core'),
  desktop(410, 'OpenGL 4.1 Core'),
  desktop(330, 'OpenGL 3.3 Core'),
  { id: 'gl460compat', label: 'OpenGL 4.6 Compatibility', choice: { api: 'opengl', version: 460, profile: 'compatibility' } },
  es(320, 'OpenGL ES 3.2'),
  es(310, 'OpenGL ES 3.1'),
  es(300, 'OpenGL ES 3.0'),
  es(100, 'OpenGL ES 1.00'),
  vulkan('1.0', '1.0'),
  vulkan('1.1', '1.3'),
  vulkan('1.2', '1.5'),
  vulkan('1.3', '1.6'),
];

export const presetById = (id: string | undefined): TargetPreset | undefined => TARGET_PRESETS.find((p) => p.id === id);

export interface TargetFile {
  default?: TargetChoice;
  files?: Record<string, TargetChoice>;
}

export function parseTargetFile(text: string): TargetFile {
  try {
    const value = JSON.parse(text) as TargetFile;
    return value && typeof value === 'object' ? { default: value.default, files: value.files ?? {} } : {};
  } catch {
    return {};
  }
}

export function resolveTarget(file: TargetFile, relativePath: string, setting: TargetChoice): TargetChoice {
  return { ...setting, ...file.default, ...file.files?.[relativePath] };
}

const VULKAN_ONLY = /\blayout\s*\([^)]*\b(?:push_constant\b|set\s*=|constant_id\b|input_attachment_index\b|local_size_[xyz]_id\b|shaderRecordEXT\b|buffer_reference\b)|\bsubpass(?:Input|Load)|#\s*extension\s+GL_(?:EXT_ray_tracing|EXT_ray_query|EXT_mesh_shader|EXT_buffer_reference|KHR_vulkan_glsl)\b/;

/** Last resort of the precedence list: a file that uses Vulkan-only constructs is checked as Vulkan GLSL. */
export function inferApi(text: string, choice: TargetChoice): TargetChoice {
  if (choice.api) return choice;
  return VULKAN_ONLY.test(text.replace(/\/\/.*|\/\*[\s\S]*?\*\//g, '')) ? { ...choice, api: 'vulkan' } : choice;
}

const API_NAMES: Record<string, string> = { opengl: 'OpenGL', opengles: 'OpenGL ES', vulkan: 'Vulkan' };

/** `opengl:460:core:fragment` (as reported by the worker) → `OpenGL 4.6 Core · Fragment`. */
export function describeTarget(encoded: string): string {
  if (encoded === 'large') return 'GLSL: large file';
  const [api, version, profile, stage] = encoded.split(':');
  const n = Number(version);
  const number = `${Math.floor(n / 100)}.${String(n % 100).replace(/0$/, '') || '0'}`;
  const profileName = api === 'opengl' && n >= 150 ? (profile === 'compatibility' ? ' Compatibility' : ' Core') : '';
  const stageName = stage === 'unknown' ? 'Unknown stage' : stage.split('_').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
  return `${API_NAMES[api] ?? api} ${number}${profileName} · ${stageName}`;
}
