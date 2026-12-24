// "Where does this built-in exist?" — a tiny spec language shared by every catalog table.
//
//   "130 es300"                        desktop 1.30+, ES 3.00+
//   "400 es- ext=GL_A,GL_B"            desktop 4.00+, never in ES, or with one of the extensions (any version)
//   "110 es100 until=140 esuntil=300"  removed from core after 1.40 (still in compatibility) and from ES 3.00
//   "- ext=GL_EXT_x stage=raygen,miss vk=only"
//
// The first token is the desktop version (`-` = never without an extension), `esNNN` the ES version (default: never).
import type { ShaderStage, ShaderTarget } from '../targets';

export interface Availability {
  gl: number | null;
  es: number | null;
  extensions: string[];
  stages: ShaderStage[] | null;
  /** First desktop core version that no longer has it. */
  until: number | null;
  esUntil: number | null;
  /** First desktop version that marks it deprecated. */
  deprecatedSince: number | null;
  vulkan: 'only' | 'never' | null;
}

const STAGE_GROUPS: Record<string, ShaderStage[]> = {
  vert: ['vertex'],
  frag: ['fragment'],
  geom: ['geometry'],
  tesc: ['tess_control'],
  tese: ['tess_evaluation'],
  comp: ['compute'],
  mesh: ['mesh'],
  task: ['task'],
  rgen: ['raygen'],
  rint: ['intersection'],
  rahit: ['anyhit'],
  rchit: ['closesthit'],
  rmiss: ['miss'],
  rcall: ['callable'],
  tess: ['tess_control', 'tess_evaluation'],
  computelike: ['compute', 'mesh', 'task'],
  deriv: ['fragment', 'compute'],
  rt: ['raygen', 'intersection', 'anyhit', 'closesthit', 'miss', 'callable'],
};

const cache = new Map<string, Availability>();

export function parseAvailability(spec: string): Availability {
  const cached = cache.get(spec);
  if (cached) {
    return cached;
  }
  const result: Availability = { gl: 110, es: null, extensions: [], stages: null, until: null, esUntil: null, deprecatedSince: null, vulkan: null };
  for (const part of spec.split(' ')) {
    const eq = part.indexOf('=');
    const key = eq < 0 ? '' : part.slice(0, eq);
    const value = part.slice(eq + 1);
    if (part === '-') {
      result.gl = null;
    } else if (/^\d+$/.test(part)) {
      result.gl = Number(part);
    } else if (/^es(\d+|-)$/.test(part)) {
      result.es = part === 'es-' ? null : Number(part.slice(2));
    } else if (key === 'ext') {
      result.extensions.push(...value.split(','));
    } else if (key === 'stage') {
      result.stages = value.split(',').flatMap((name) => STAGE_GROUPS[name] ?? [name as ShaderStage]);
    } else if (key === 'until') {
      result.until = Number(value);
    } else if (key === 'esuntil') {
      result.esUntil = Number(value);
    } else if (key === 'dep') {
      result.deprecatedSince = Number(value);
    } else if (key === 'vk') {
      result.vulkan = value as 'only' | 'never';
    } else if (part !== '') {
      throw new Error(`bad availability token '${part}' in '${spec}'`);
    }
  }
  cache.set(spec, result);
  return result;
}

export type AvailabilityStatus = 'ok' | 'stage' | 'version' | 'extension' | 'removed' | 'api';

export function enabledExtension(target: ShaderTarget, names: readonly string[]): string | null {
  for (const name of names) {
    const behavior = target.extensions.get(name);
    if (behavior !== undefined && behavior !== 'disable') {
      return name;
    }
  }
  return null;
}

export function availabilityStatus(spec: string, target: ShaderTarget): AvailabilityStatus {
  const a = parseAvailability(spec);
  const es = target.api === 'opengles';
  if ((a.vulkan === 'only' && target.api !== 'vulkan') || (a.vulkan === 'never' && target.api === 'vulkan')) {
    return 'api';
  }
  if (a.stages && target.stage !== 'unknown' && !a.stages.includes(target.stage)) {
    return 'stage';
  }
  const extended = enabledExtension(target, a.extensions) !== null;
  const minimum = es ? a.es : a.gl;
  const until = es ? a.esUntil : a.until;
  if (until !== null && target.version >= until && (es || target.profile !== 'compatibility')) {
    return 'removed';
  }
  if ((minimum !== null && target.version >= minimum) || extended) {
    return 'ok';
  }
  if (a.extensions.length > 0) {
    return 'extension';
  }
  return minimum === null ? 'api' : 'version';
}

export function isDeprecated(spec: string, target: ShaderTarget): boolean {
  const a = parseAvailability(spec);
  return (a.deprecatedSince !== null && target.api !== 'opengles' && target.version >= a.deprecatedSince) || availabilityStatus(spec, target) === 'removed';
}

/** Human readable requirement, e.g. "GLSL 4.00, GLSL ES 3.10 or #extension GL_ARB_gpu_shader5". */
export function describeAvailability(spec: string): string {
  const a = parseAvailability(spec);
  const version = (v: number): string => (v / 100).toFixed(2);
  const parts: string[] = [];
  if (a.gl !== null) {
    parts.push(`GLSL ${version(a.gl)}`);
  }
  if (a.es !== null) {
    parts.push(`GLSL ES ${version(a.es)}`);
  }
  parts.push(...a.extensions.map((name) => `#extension ${name}`));
  let text = parts.join(' or ');
  if (a.stages) {
    text += ` (${a.stages.join(', ')} only)`;
  }
  if (a.until !== null) {
    text += `; removed from core ${version(a.until)}`;
  }
  if (a.vulkan) {
    text += a.vulkan === 'only' ? '; Vulkan only' : '; not available for Vulkan';
  }
  return text;
}
