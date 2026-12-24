// User uniforms and their annotations → controls of the preview panel.
//   uniform float speed;   // @range(0, 4, 0.1) @default(1)
//   uniform vec3  tint;    // @color @default(1, 0.5, 0)
//   uniform vec2  centre;  // @pad
import { SHADERTOY_UNIFORMS, stripComments } from './source';

export type ControlKind = 'slider' | 'checkbox' | 'color' | 'pad' | 'texture' | 'auto';

export interface UniformControl {
  name: string;
  type: string;
  kind: ControlKind;
  /** Number of scalar components (0 for samplers). */
  size: number;
  integer: boolean;
  min: number;
  max: number;
  step: number;
  value: number[];
  /** For `auto`: what the preview feeds it. */
  source?: 'time' | 'resolution' | 'mouse';
}

const SIZES: Record<string, number> = { float: 1, int: 1, uint: 1, bool: 1, vec2: 2, vec3: 3, vec4: 4, ivec2: 2, ivec3: 3, ivec4: 4, mat2: 4, mat3: 9, mat4: 16, sampler2D: 0 };

const AUTO: Record<string, UniformControl['source']> = {
  time: 'time', u_time: 'time', uTime: 'time',
  resolution: 'resolution', u_resolution: 'resolution', uResolution: 'resolution',
  mouse: 'mouse', u_mouse: 'mouse', uMouse: 'mouse',
};

const BUILTIN = new Set(SHADERTOY_UNIFORMS.map(([, name]) => name.replace(/\[.*/, '')));

const numbers = (text: string): number[] =>
  (text.replace(/^\s*(?:[ui]?vec[234]|mat[234]|float|int|bool)\s*\(/, '').match(/true|false|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/gi) ?? []).map((n) => (n === 'true' ? 1 : n === 'false' ? 0 : Number(n)));

function identity(type: string): number[] {
  const n = Number(type.slice(3));
  return Array.from({ length: n * n }, (_, i) => (i % (n + 1) === 0 ? 1 : 0));
}

function fit(values: number[], size: number): number[] {
  if (values.length === 1 && size > 1) return Array<number>(size).fill(values[0]);
  return Array.from({ length: size }, (_, i) => values[i] ?? 0);
}

export function parseUniforms(text: string): UniformControl[] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const code = stripComments(lines.join('\n')).split('\n');
  const out: UniformControl[] = [];
  const seen = new Set<string>();
  code.forEach((line, index) => {
    const m = /^\s*(?:layout\s*\([^)]*\)\s*)?uniform\s+(?:(?:highp|mediump|lowp)\s+)?(\w+)\s+([^;]+);/.exec(line);
    if (!m || !Object.hasOwn(SIZES, m[1])) return;
    const type = m[1];
    const size = SIZES[type];
    // Annotations: the rest of this line, else a comment-only line directly above.
    const own = /\/\/(.*)$/.exec(lines[index])?.[1];
    const above = /^\s*\/\/(.*)$/.exec(lines[index - 1] ?? '')?.[1];
    const note = own?.includes('@') ? own : (above ?? '');
    const range = /@range\s*\(([^)]*)\)/.exec(note);
    const annotated = /@default\s*\(([^)]*)\)/.exec(note);
    const [declarator, initialiser] = m[2].split(/=(.*)/s);
    const names = (initialiser === undefined ? m[2] : declarator).split(',').map((n) => n.trim());
    for (const name of names) {
      // Arrays have no control; ShaderToy inputs are fed by the preview itself.
      if (!/^\w+$/.test(name) || BUILTIN.has(name) || seen.has(name)) continue;
      seen.add(name);
      const integer = /^(i|u|bool)/.test(type);
      const given = annotated ? numbers(annotated[1]) : initialiser !== undefined ? numbers(initialiser) : null;
      const value = size === 0 ? [] : given?.length ? fit(given, size) : type.startsWith('mat') ? identity(type) : fit([type === 'bool' ? 0 : 0.5], size);
      if (integer && !given) value.fill(0);
      const bounds = range ? numbers(range[1]) : [];
      const min = bounds[0] ?? Math.min(0, ...value);
      const max = bounds[1] ?? Math.max(integer ? 10 : 1, ...value);
      const step = bounds[2] ?? (integer ? 1 : (max - min) / 200);
      const auto = Object.hasOwn(AUTO, name) ? AUTO[name] : undefined;
      const isAuto = (auto === 'time' && type === 'float') || ((auto === 'resolution' || auto === 'mouse') && (type === 'vec2' || (auto === 'mouse' && type === 'vec4') || (auto === 'resolution' && type === 'vec3')));
      const kind: ControlKind = size === 0 ? 'texture' : isAuto ? 'auto' : type === 'bool' ? 'checkbox' : /@color\b/.test(note) && (type === 'vec3' || type === 'vec4') ? 'color' : /@pad\b/.test(note) && type === 'vec2' ? 'pad' : 'slider';
      out.push({ name, type, kind, size, integer, min, max, step, value, ...(isAuto ? { source: auto } : {}) });
    }
  });
  return out;
}

export const toHex = (rgb: readonly number[]): string =>
  `#${[0, 1, 2].map((i) => Math.round(Math.min(1, Math.max(0, rgb[i] ?? 0)) * 255).toString(16).padStart(2, '0')).join('')}`;

export const fromHex = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

/** Keeps the values the user already set for uniforms that still exist with the same size. */
export function mergeValues(controls: readonly UniformControl[], previous: Record<string, number[]>): Record<string, number[]> {
  return Object.fromEntries(controls.filter((c) => c.size > 0).map((c) => [c.name, Object.hasOwn(previous, c.name) && previous[c.name].length === c.size ? previous[c.name] : c.value]));
}
