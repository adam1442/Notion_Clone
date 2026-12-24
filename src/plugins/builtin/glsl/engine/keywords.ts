// The GLSL keyword table: which word is a keyword / reserved word in which version, profile and API.
import type { ShaderTarget } from './targets';

export type KeywordCategory =
  | 'type'
  | 'storage' // const in out inout attribute varying uniform buffer shared
  | 'precision-qualifier' // highp mediump lowp
  | 'precision' // the `precision` statement
  | 'interpolation'
  | 'auxiliary'
  | 'memory'
  | 'invariant'
  | 'precise'
  | 'layout'
  | 'subroutine'
  | 'other-qualifier' // rayPayloadEXT, perprimitiveEXT, nonuniformEXT ...
  | 'struct'
  | 'control'
  | 'jump-extension' // demote, terminateInvocation, terminateRayEXT, ignoreIntersectionEXT
  | 'reserved';

export interface KeywordInfo {
  readonly name: string;
  readonly category: KeywordCategory;
  /** First desktop version in which the word is a keyword (`null` = never on desktop). */
  readonly since: number | null;
  readonly until: number | null;
  readonly esSince: number | null;
  readonly esUntil: number | null;
  /** Active when any of these extensions is enabled (or the target is Vulkan for `vulkan`). */
  readonly extensions: readonly string[];
  readonly vulkan: boolean;
  /** Before `since` the word is reserved (using it as a name is an error) rather than free. */
  readonly reservedBefore: boolean;
}

export const KEYWORDS = new Map<string, KeywordInfo>();

interface Options {
  since?: number | null;
  until?: number | null;
  es?: number | null;
  esUntil?: number | null;
  ext?: string[];
  vulkan?: boolean;
  reservedBefore?: boolean;
}

function add(name: string, category: KeywordCategory, options: Options = {}): void {
  KEYWORDS.set(name, {
    name,
    category,
    since: options.since === undefined ? 110 : options.since,
    until: options.until ?? null,
    esSince: options.es === undefined ? 100 : options.es,
    esUntil: options.esUntil ?? null,
    extensions: options.ext ?? [],
    vulkan: options.vulkan ?? false,
    reservedBefore: options.reservedBefore ?? false,
  });
}

const ALL = ['', 'i', 'u'] as const;

function buildTypes(): void {
  for (const name of ['void', 'bool', 'int', 'float']) {
    add(name, 'type');
  }
  add('uint', 'type', { since: 130, es: 300 });
  for (const n of [2, 3, 4]) {
    add(`vec${n}`, 'type');
    add(`bvec${n}`, 'type');
    add(`ivec${n}`, 'type');
    add(`uvec${n}`, 'type', { since: 130, es: 300 });
    add(`mat${n}`, 'type');
    add(`dvec${n}`, 'type', { since: 400, es: null, reservedBefore: true });
    add(`dmat${n}`, 'type', { since: 400, es: null, reservedBefore: true });
    for (const m of [2, 3, 4]) {
      if (m !== n) {
        add(`mat${n}x${m}`, 'type', { since: 120, es: 300 });
        add(`dmat${n}x${m}`, 'type', { since: 400, es: null, reservedBefore: true });
      }
    }
  }
  add('double', 'type', { since: 400, es: null, reservedBefore: true });

  // Sampler / image / texture families: [suffix, desktop since, es since]
  const samplerKinds: Array<[string, number | null, number | null, boolean]> = [
    ['1D', 110, null, true],
    ['2D', 110, 100, true],
    ['3D', 110, 300, false],
    ['Cube', 110, 100, true],
    ['2DRect', 140, null, true],
    ['1DArray', 130, null, true],
    ['2DArray', 130, 300, true],
    ['CubeArray', 400, 320, true],
    ['Buffer', 140, 320, false],
    ['2DMS', 150, 310, false],
    ['2DMSArray', 150, 320, false],
  ];
  for (const [suffix, since, es, hasShadow] of samplerKinds) {
    add(`sampler${suffix}`, 'type', { since, es });
    if (hasShadow) {
      const shadowSince = suffix === 'Cube' || suffix === '2DArray' ? 130 : since;
      const shadowEs = suffix === 'Cube' || suffix === '2DArray' ? 300 : es;
      add(`sampler${suffix}Shadow`, 'type', { since: shadowSince, es: suffix === '2D' ? 300 : shadowEs });
    }
    for (const prefix of ['i', 'u']) {
      add(`${prefix}sampler${suffix}`, 'type', { since: Math.max(130, since ?? 130), es: es === null ? null : Math.max(300, es) });
    }
    add(`texture${suffix}`, 'type', { since: null, es: null, vulkan: true });
    for (const prefix of ['i', 'u']) {
      add(`${prefix}texture${suffix}`, 'type', { since: null, es: null, vulkan: true });
    }
    // image types: desktop 4.20, ES 3.10
    const imageKinds = ['1D', '2D', '3D', '2DRect', 'Cube', 'Buffer', '1DArray', '2DArray', 'CubeArray', '2DMS', '2DMSArray'];
    if (imageKinds.includes(suffix)) {
      const imageEs = ['2D', '3D', 'Cube', '2DArray'].includes(suffix) ? 310 : ['Buffer', 'CubeArray'].includes(suffix) ? 320 : null;
      for (const prefix of ALL) {
        add(`${prefix}image${suffix}`, 'type', { since: 420, es: imageEs });
      }
    }
  }
  add('sampler', 'type', { since: null, es: null, vulkan: true });
  add('samplerShadow', 'type', { since: null, es: null, vulkan: true });
  for (const prefix of ALL) {
    add(`${prefix}subpassInput`, 'type', { since: null, es: null, vulkan: true });
    add(`${prefix}subpassInputMS`, 'type', { since: null, es: null, vulkan: true });
  }
  add('atomic_uint', 'type', { since: 420, es: 310 });
  add('samplerExternalOES', 'type', { since: null, es: 100, ext: ['GL_OES_EGL_image_external', 'GL_OES_EGL_image_external_essl3'] });
  add('sampler2DRectShadow', 'type', { since: 140, es: null });

  // Explicit arithmetic types and 64-bit integers.
  const sized: Array<[string, string[]]> = [
    ['8', ['GL_EXT_shader_explicit_arithmetic_types', 'GL_EXT_shader_explicit_arithmetic_types_int8', 'GL_NV_gpu_shader5']],
    ['16', ['GL_EXT_shader_explicit_arithmetic_types', 'GL_EXT_shader_explicit_arithmetic_types_int16', 'GL_AMD_gpu_shader_int16', 'GL_NV_gpu_shader5']],
    ['32', ['GL_EXT_shader_explicit_arithmetic_types', 'GL_EXT_shader_explicit_arithmetic_types_int32', 'GL_NV_gpu_shader5']],
    ['64', ['GL_EXT_shader_explicit_arithmetic_types', 'GL_EXT_shader_explicit_arithmetic_types_int64', 'GL_ARB_gpu_shader_int64', 'GL_NV_gpu_shader5']],
  ];
  for (const [bits, ext] of sized) {
    add(`int${bits}_t`, 'type', { since: 110, es: 100, ext });
    add(`uint${bits}_t`, 'type', { since: 110, es: 100, ext });
    for (const n of [2, 3, 4]) {
      add(`i${bits}vec${n}`, 'type', { since: 110, es: 100, ext });
      add(`u${bits}vec${n}`, 'type', { since: 110, es: 100, ext });
    }
  }
  const floats: Array<[string, string[]]> = [
    ['16', ['GL_EXT_shader_explicit_arithmetic_types', 'GL_EXT_shader_explicit_arithmetic_types_float16', 'GL_AMD_gpu_shader_half_float', 'GL_NV_gpu_shader5']],
    ['32', ['GL_EXT_shader_explicit_arithmetic_types', 'GL_EXT_shader_explicit_arithmetic_types_float32']],
    ['64', ['GL_EXT_shader_explicit_arithmetic_types', 'GL_EXT_shader_explicit_arithmetic_types_float64', 'GL_ARB_gpu_shader_fp64']],
  ];
  for (const [bits, ext] of floats) {
    add(`float${bits}_t`, 'type', { since: 110, es: 100, ext });
    for (const n of [2, 3, 4]) {
      add(`f${bits}vec${n}`, 'type', { since: 110, es: 100, ext });
      add(`f${bits}mat${n}`, 'type', { since: 110, es: 100, ext });
      for (const m of [2, 3, 4]) {
        if (m !== n) {
          add(`f${bits}mat${n}x${m}`, 'type', { since: 110, es: 100, ext });
        }
      }
    }
  }
  add('accelerationStructureEXT', 'type', { since: 460, es: null, ext: ['GL_EXT_ray_tracing', 'GL_EXT_ray_query'] });
  add('accelerationStructureNV', 'type', { since: 460, es: null, ext: ['GL_NV_ray_tracing'] });
  add('rayQueryEXT', 'type', { since: 460, es: null, ext: ['GL_EXT_ray_query'] });
}

function buildQualifiers(): void {
  add('const', 'storage');
  add('in', 'storage');
  add('out', 'storage');
  add('inout', 'storage');
  add('uniform', 'storage');
  add('attribute', 'storage', { since: 110, es: 100, esUntil: 300 });
  add('varying', 'storage', { since: 110, es: 100, esUntil: 300 });
  add('buffer', 'storage', { since: 430, es: 310 });
  add('shared', 'storage', { since: 430, es: 310 });
  add('highp', 'precision-qualifier', { since: 130, es: 100 });
  add('mediump', 'precision-qualifier', { since: 130, es: 100 });
  add('lowp', 'precision-qualifier', { since: 130, es: 100 });
  add('precision', 'precision', { since: 130, es: 100 });
  add('centroid', 'auxiliary', { since: 120, es: 300 });
  add('sample', 'auxiliary', { since: 400, es: 320 });
  add('patch', 'auxiliary', { since: 400, es: 320 });
  add('flat', 'interpolation', { since: 130, es: 300 });
  add('smooth', 'interpolation', { since: 130, es: 300 });
  add('noperspective', 'interpolation', { since: 130, es: null });
  for (const name of ['coherent', 'volatile', 'restrict', 'readonly', 'writeonly']) {
    add(name, 'memory', { since: 420, es: 310 });
  }
  add('invariant', 'invariant');
  add('precise', 'precise', { since: 400, es: 320 });
  add('layout', 'layout', { since: 130, es: 300 });
  add('subroutine', 'subroutine', { since: 400, es: null });
  add('struct', 'struct');
  for (const name of ['if', 'else', 'for', 'while', 'do', 'break', 'continue', 'return', 'discard']) {
    add(name, 'control');
  }
  add('switch', 'control', { since: 130, es: 300 });
  add('case', 'control', { since: 130, es: 300 });
  add('default', 'control', { since: 130, es: 300 });

  const rayTracing = ['GL_EXT_ray_tracing'];
  for (const name of ['rayPayloadEXT', 'rayPayloadInEXT', 'hitAttributeEXT', 'callableDataEXT', 'callableDataInEXT', 'shaderRecordEXT']) {
    add(name, 'other-qualifier', { since: 460, es: null, ext: rayTracing });
  }
  const nvRayTracing = ['GL_NV_ray_tracing'];
  for (const name of ['rayPayloadNV', 'rayPayloadInNV', 'hitAttributeNV', 'callableDataNV', 'callableDataInNV', 'shaderRecordNV']) {
    add(name, 'other-qualifier', { since: 460, es: null, ext: nvRayTracing });
  }
  add('taskPayloadSharedEXT', 'other-qualifier', { since: 460, es: null, ext: ['GL_EXT_mesh_shader'] });
  add('perprimitiveEXT', 'other-qualifier', { since: 460, es: null, ext: ['GL_EXT_mesh_shader', 'GL_EXT_fragment_shading_rate'] });
  for (const name of ['perprimitiveNV', 'perviewNV', 'perTaskNV', 'taskNV']) {
    add(name, 'other-qualifier', { since: 460, es: null, ext: ['GL_NV_mesh_shader'] });
  }
  add('pervertexEXT', 'other-qualifier', { since: 460, es: null, ext: ['GL_EXT_fragment_shader_barycentric'] });
  add('pervertexNV', 'other-qualifier', { since: 460, es: null, ext: ['GL_NV_fragment_shader_barycentric'] });
  add('nonuniformEXT', 'other-qualifier', { since: 460, es: null, ext: ['GL_EXT_nonuniform_qualifier'] });
  add('demote', 'jump-extension', { since: 460, es: null, ext: ['GL_EXT_demote_to_helper_invocation'] });
  add('terminateInvocation', 'jump-extension', { since: 460, es: null, ext: ['GL_EXT_terminate_invocation'] });
  add('terminateRayEXT', 'jump-extension', { since: 460, es: null, ext: rayTracing });
  add('ignoreIntersectionEXT', 'jump-extension', { since: 460, es: null, ext: rayTracing });
}

function buildReserved(): void {
  const everywhere = [
    'common', 'partition', 'active', 'asm', 'class', 'union', 'enum', 'typedef', 'template', 'this', 'resource', 'goto', 'inline', 'noinline',
    'public', 'static', 'extern', 'external', 'interface', 'long', 'short', 'half', 'fixed', 'unsigned', 'superp', 'input', 'output',
    'hvec2', 'hvec3', 'hvec4', 'fvec2', 'fvec3', 'fvec4', 'sampler3DRect', 'filter', 'sizeof', 'cast', 'namespace', 'using',
  ];
  for (const name of everywhere) {
    add(name, 'reserved');
  }
}

buildTypes();
buildQualifiers();
buildReserved();

export const TYPE_NAMES: ReadonlySet<string> = new Set([...KEYWORDS.values()].filter((info) => info.category === 'type').map((info) => info.name));

export type KeywordStatus = 'keyword' | 'reserved' | 'identifier';

function inRange(version: number, since: number | null, until: number | null): boolean {
  return since !== null && version >= since && (until === null || version < until);
}

function extensionOn(target: ShaderTarget, name: string): boolean {
  const behavior = target.extensions.get(name);
  return behavior !== undefined && behavior !== 'disable';
}

/** How `word` is classified for `target`. */
export function keywordStatus(word: string, target: ShaderTarget): KeywordStatus {
  const info = KEYWORDS.get(word);
  if (!info) {
    return 'identifier';
  }
  if (info.category === 'reserved') {
    return 'reserved';
  }
  if (info.extensions.length > 0 || info.vulkan) {
    if (info.vulkan && (target.api === 'vulkan' || extensionOn(target, 'GL_KHR_vulkan_glsl'))) {
      return 'keyword';
    }
    if (info.extensions.some((extension) => extensionOn(target, extension))) {
      return 'keyword';
    }
    return 'identifier';
  }
  const active = target.api === 'opengles' ? inRange(target.version, info.esSince, info.esUntil) : inRange(target.version, info.since, info.until);
  if (active) {
    return 'keyword';
  }
  const mayReserve = info.reservedBefore && target.api !== 'opengles' && info.since !== null && target.version < info.since;
  const esReserve = info.reservedBefore && target.api === 'opengles';
  return mayReserve || esReserve ? 'reserved' : 'identifier';
}

export type ReservedNameKind = 'gl-prefix' | 'double-underscore' | null;

/** Names the user must not declare: `gl_*` is the built-in namespace, `__` is reserved for the implementation. */
export function reservedNameKind(name: string): ReservedNameKind {
  if (name.startsWith('gl_')) {
    return 'gl-prefix';
  }
  if (name.includes('__')) {
    return 'double-underscore';
  }
  return null;
}

const QUALIFIER_CATEGORIES: ReadonlySet<string> = new Set([
  'storage',
  'precision-qualifier',
  'interpolation',
  'auxiliary',
  'memory',
  'invariant',
  'precise',
  'layout',
  'subroutine',
  'other-qualifier',
]);

export function isQualifierCategory(category: string): boolean {
  return QUALIFIER_CATEGORIES.has(category);
}
