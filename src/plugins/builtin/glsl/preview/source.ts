// Turns editor text into a WebGL2 (GLSL ES 3.00) program. Everything injected sits ABOVE the user's first line or
// BELOW the last one, and user lines are only rewritten in place, so `glLine - preludeLines` is the editor line.
import type { ShaderStage } from '../engine/targets';

export type PreviewMode = 'shadertoy' | 'es' | 'converted';

export interface PreviewProgram {
  ok: true;
  mode: PreviewMode;
  vertex: string;
  fragment: string;
  preludeLines: number;
  userLines: number;
  /** What was changed to make the shader run. */
  notes: string[];
}

export interface NotPreviewable {
  ok: false;
  reasons: string[];
}

export const SHADERTOY_UNIFORMS: readonly [string, string][] = [
  ['vec3', 'iResolution'],
  ['float', 'iTime'],
  ['float', 'iTimeDelta'],
  ['int', 'iFrame'],
  ['vec4', 'iMouse'],
  ['vec4', 'iDate'],
  ['sampler2D', 'iChannel0'],
  ['sampler2D', 'iChannel1'],
  ['sampler2D', 'iChannel2'],
  ['sampler2D', 'iChannel3'],
  ['vec3', 'iChannelResolution[4]'],
];

/** Replaces comments with spaces (newlines stay) so that detection ignores commented-out code. */
export function stripComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?(\*\/|$)|\/\/[^\n]*/g, (m) => m.replace(/[^\n]/g, ' '));
}

const STAGE_REASONS: Partial<Record<ShaderStage, string>> = {
  vertex: 'Vertex shaders are not previewable: the preview runs a fragment shader over a full-screen triangle. Open the fragment shader of this program.',
  geometry: 'Geometry shaders are not previewable: WebGL2 has no geometry stage.',
  tess_control: 'Tessellation shaders are not previewable: WebGL2 has no tessellation stages.',
  tess_evaluation: 'Tessellation shaders are not previewable: WebGL2 has no tessellation stages.',
  compute: 'Compute shaders are not previewable: WebGL2 has no compute stage.',
  mesh: 'Mesh shaders are not previewable in WebGL2.',
  task: 'Task shaders are not previewable in WebGL2.',
};

const UNSUPPORTED: readonly [RegExp, string][] = [
  [/^\s*#\s*include\b/m, '#include is not expanded by the preview.'],
  [/\bpush_constant\b|\bset\s*=|\bsubpassInput/, 'Vulkan-only constructs (descriptor sets, push constants, subpass inputs) have no WebGL2 equivalent.'],
  [/\bbuffer\s+\w+\s*\{/, 'Storage buffers (SSBO) are not available in WebGL2.'],
  [/\b[iu]?image(1D|2D|3D|Cube|Buffer|2DArray|2DMS)\b/, 'Image load/store is not available in WebGL2.'],
  [/\b(sampler1D|sampler2DRect|samplerBuffer|sampler2DMS|samplerCubeArray)\b/, '1D, rectangle, buffer, multisample and cube-array samplers are not available in WebGL2.'],
  [/\b(double|dvec[234]|dmat[234])\b/, 'Double precision is not available in WebGL2.'],
  [/\b(atomic_uint|subroutine)\b/, 'Atomic counters and subroutines are not available in WebGL2.'],
  [/\b(samplerCube|sampler3D)\s+\w+/, 'Cube-map and 3D textures are not supported by the preview.'],
  [/\buniform\s+\w+\s*\{/, 'Uniform blocks are not supported by the preview; use plain uniforms.'],
];

const HAS_MAIN_IMAGE = /\bvoid\s+mainImage\s*\(/;
const HAS_MAIN = /\bvoid\s+main\s*\(/;

export const isShaderToy = (text: string): boolean => {
  const code = stripComments(text);
  return HAS_MAIN_IMAGE.test(code) && !HAS_MAIN.test(code);
};

const INPUT = /^\s*(?:(?:flat|smooth|centroid)\s+)*in\s+(?:(?:highp|mediump|lowp)\s+)?(float|vec2|vec3|vec4)\s+(\w+)\s*;/gm;
const FROM_UV: Record<string, string> = { float: 'p.x', vec2: 'p', vec3: 'vec3(p, 0.0)', vec4: 'vec4(p, 0.0, 1.0)' };

/** A full-screen triangle that feeds every `in` of the fragment shader with the 0..1 coordinate. */
export function vertexShader(code: string): string {
  const inputs = [...code.matchAll(INPUT)].map((m) => ({ type: m[1], name: m[2] }));
  return [
    '#version 300 es',
    ...inputs.map((i) => `out ${i.type} ${i.name};`),
    'void main() {',
    '  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));',
    ...inputs.map((i) => `  ${i.name} = ${FROM_UV[i.type]};`),
    '  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);',
    '}',
    '',
  ].join('\n');
}

export function buildPreview(text: string, stage: ShaderStage): PreviewProgram | NotPreviewable {
  const code = stripComments(text);
  const shadertoy = isShaderToy(text);
  if (!shadertoy) {
    const reason = STAGE_REASONS[stage] ?? (/^(ray|intersection|anyhit|closesthit|miss|callable)/.test(stage) ? 'Ray tracing shaders are not previewable in WebGL2.' : null);
    if (reason) return { ok: false, reasons: [reason] };
    if (!HAS_MAIN.test(code)) return { ok: false, reasons: ['No entry point: write `void main()` or a ShaderToy `void mainImage(out vec4, in vec2)`.'] };
  }
  const reasons = UNSUPPORTED.filter(([pattern]) => pattern.test(code)).map(([, reason]) => reason);
  if (reasons.length) return { ok: false, reasons };

  const notes: string[] = [];
  const version = /^\s*#\s*version\s+(\d+)\s*(\w*)/m.exec(code);
  const es300 = version?.[1] === '300' && version[2] === 'es';
  const mode: PreviewMode = shadertoy ? 'shadertoy' : es300 ? 'es' : 'converted';
  if (mode === 'converted') notes.push(`Converted ${version ? `#version ${version[1]} ${version[2]}`.trim() : 'a shader without #version'} to GLSL ES 3.00. ES 3.00 has no implicit int → float conversion.`);

  let removedExtension = false;
  let user = text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => {
      if (/^\s*#\s*version\b/.test(line)) return '';
      if (/^\s*#\s*extension\b/.test(line)) {
        removedExtension = true;
        return '';
      }
      return (
        line
          // Varyings and samplers may not carry location / binding qualifiers in ES 3.00.
          .replace(/\blayout\s*\([^)]*\)\s*(?=(?:flat\s+|smooth\s+)?in\b|uniform\b)/, '')
          // Uniform initialisers become the default of the control instead.
          .replace(/^(\s*uniform\b[^=;/]*?)\s*=\s*[^;]*;/, '$1;')
      );
    })
    .join('\n');
  if (removedExtension) notes.push('#extension directives were removed.');

  const prelude = ['#version 300 es', 'precision highp float;', 'precision highp int;', 'precision highp sampler2D;'];
  if (shadertoy) {
    for (const [type, name] of SHADERTOY_UNIFORMS) {
      if (!new RegExp(`\\buniform\\b[^;]*\\b${name.replace(/\[.*/, '')}\\b`).test(code)) prelude.push(`uniform ${type} ${name};`);
    }
  }
  const legacy = !es300 && /\b(texture2D|gl_FragColor)\b/.test(code);
  if (legacy || shadertoy) prelude.push('#define texture2D texture');
  const fragColor = !es300 && /\bgl_FragColor\b/.test(code) && !shadertoy;
  if (fragColor) {
    prelude.push('out vec4 kk_FragColor;', '#define gl_FragColor kk_FragColor');
    notes.push('gl_FragColor is mapped to a declared output.');
  }

  if (!user.endsWith('\n')) user += '\n';
  const userLines = user.split('\n').length - 1;
  const suffix = shadertoy
    ? [
        'out vec4 kk_FragColor;',
        'void main() {',
        '  vec4 color = vec4(0.0, 0.0, 0.0, 1.0);',
        '  mainImage(color, gl_FragCoord.xy);',
        '  kk_FragColor = vec4(color.rgb, 1.0);',
        '}',
        '',
      ].join('\n')
    : '';
  return {
    ok: true,
    mode,
    vertex: vertexShader(stripComments(user)),
    fragment: `${prelude.join('\n')}\n${user}${suffix}`,
    preludeLines: prelude.length,
    userLines,
    notes,
  };
}

export interface LogEntry {
  severity: 'error' | 'warning';
  /** Editor line (1-based). */
  line: number;
  message: string;
}

/** Parses `getShaderInfoLog` / `getProgramInfoLog` (ANGLE format) and maps lines back to the editor. */
export function mapLog(log: string, program: { preludeLines: number; userLines: number }): LogEntry[] {
  const out: LogEntry[] = [];
  for (const raw of log.split('\n')) {
    const text = raw.replace(/\0/g, '').trim();
    if (!text) continue;
    const m = /^(ERROR|WARNING):\s*(\d+):(\d+):\s*(.*)$/.exec(text);
    if (!m) {
      out.push({ severity: /^warning/i.test(text) ? 'warning' : 'error', line: 1, message: text });
      continue;
    }
    let line = Number(m[3]) - program.preludeLines;
    let message = m[4].replace(/^'' : /, '');
    if (line > program.userLines) message += ' (reported in the generated wrapper; check the signature of mainImage)';
    line = Math.min(Math.max(line, 1), Math.max(program.userLines, 1));
    out.push({ severity: m[1] === 'WARNING' ? 'warning' : 'error', line, message });
  }
  return out;
}
