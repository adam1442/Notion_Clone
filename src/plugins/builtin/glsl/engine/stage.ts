// Shader stage resolution: pragma / marker comment → file name (double extension first) → extension → content.
import type { ShaderStage } from './targets';

const EXTENSION_STAGES: Record<string, ShaderStage> = {
  vert: 'vertex',
  frag: 'fragment',
  geom: 'geometry',
  geo: 'geometry',
  tesc: 'tess_control',
  tese: 'tess_evaluation',
  comp: 'compute',
  com: 'compute',
  mesh: 'mesh',
  task: 'task',
  rgen: 'raygen',
  rint: 'intersection',
  rahit: 'anyhit',
  rchit: 'closesthit',
  rmiss: 'miss',
  rcall: 'callable',
  vs: 'vertex',
  fs: 'fragment',
  gs: 'geometry',
  cs: 'compute',
  glslv: 'vertex',
  glslf: 'fragment',
  glslg: 'geometry',
  glslc: 'compute',
};

/** Extensions that are plain GLSL by themselves. */
const UNAMBIGUOUS_GLSL_EXTENSIONS = new Set(['glsl', 'vert', 'frag', 'geom', 'geo', 'tesc', 'tese', 'comp', 'mesh', 'task', 'rgen', 'rint', 'rahit', 'rchit', 'rmiss', 'rcall', 'glslv', 'glslf', 'glslg', 'glslc']);
/** Extensions shared with other languages/tools: GLSL only when sniffed or user-associated. */
const AMBIGUOUS_EXTENSIONS = new Set(['com', 'vs', 'fs', 'gs', 'cs', 'glsli', 'glslinc', 'inc', 'h']);

const PRAGMA_STAGE_NAMES: Record<string, ShaderStage> = {
  vertex: 'vertex',
  vert: 'vertex',
  fragment: 'fragment',
  frag: 'fragment',
  geometry: 'geometry',
  geom: 'geometry',
  tesscontrol: 'tess_control',
  tess_control: 'tess_control',
  tesc: 'tess_control',
  tesseval: 'tess_evaluation',
  tess_evaluation: 'tess_evaluation',
  tese: 'tess_evaluation',
  compute: 'compute',
  comp: 'compute',
  mesh: 'mesh',
  task: 'task',
  rgen: 'raygen',
  raygen: 'raygen',
  rint: 'intersection',
  intersection: 'intersection',
  rahit: 'anyhit',
  anyhit: 'anyhit',
  rchit: 'closesthit',
  closesthit: 'closesthit',
  rmiss: 'miss',
  miss: 'miss',
  rcall: 'callable',
  callable: 'callable',
};

export function stageFromName(name: string): ShaderStage | null {
  return PRAGMA_STAGE_NAMES[name.trim().toLowerCase()] ?? null;
}

function baseName(path: string): string {
  const slash = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
  return path.slice(slash + 1);
}

/** `a.vert.glsl` → vertex (stage from the first extension), `a.frag` → fragment. */
export function stageFromFileName(path: string): { stage: ShaderStage; viaDoubleExtension: boolean } | null {
  const parts = baseName(path).toLowerCase().split('.');
  if (parts.length < 2) {
    return null;
  }
  const last = parts[parts.length - 1];
  if (last === 'glsl' && parts.length >= 3) {
    const stage = EXTENSION_STAGES[parts[parts.length - 2]];
    if (stage) {
      return { stage, viaDoubleExtension: true };
    }
  }
  const stage = EXTENSION_STAGES[last];
  return stage ? { stage, viaDoubleExtension: false } : null;
}

export function isAmbiguousExtension(path: string): boolean {
  const parts = baseName(path).toLowerCase().split('.');
  return parts.length >= 2 && AMBIGUOUS_EXTENSIONS.has(parts[parts.length - 1]);
}

export function hasGlslExtension(path: string): boolean {
  const parts = baseName(path).toLowerCase().split('.');
  return parts.length >= 2 && UNAMBIGUOUS_GLSL_EXTENSIONS.has(parts[parts.length - 1]);
}

const MARKER_PATTERNS: readonly RegExp[] = [
  /#\s*pragma\s+shader_stage\s*\(\s*([A-Za-z_]+)\s*\)/,
  /#\s*pragma\s+stage\s*\(\s*([A-Za-z_]+)\s*\)/,
  /\/\/\s*@stage\s+([A-Za-z_]+)/,
];

/** Looks for a stage marker in the first 20 lines. */
export function stageFromMarker(text: string): ShaderStage | null {
  const head = text.split(/\r\n|\r|\n/, 20);
  for (const line of head) {
    for (const pattern of MARKER_PATTERNS) {
      const match = pattern.exec(line);
      if (match) {
        const stage = stageFromName(match[1]);
        if (stage) {
          return stage;
        }
      }
    }
  }
  return null;
}

/** Content heuristics: which stage does this code look like? */
export function sniffStage(text: string): ShaderStage {
  if (/\blocal_size_[xyz]\b/.test(text) && /\bin\b/.test(text)) {
    return 'compute';
  }
  if (/\blayout\s*\([^)]*\boutputs?\b|\bgl_MeshVerticesEXT\b|\bSetMeshOutputsEXT\b/.test(text)) {
    return 'mesh';
  }
  if (/\bEmitMeshTasksEXT\b|\btaskPayloadSharedEXT\b/.test(text)) {
    return 'task';
  }
  if (/\bgl_TessLevelOuter\b/.test(text) && /\bgl_InvocationID\b/.test(text) && /\bvertices\s*=/.test(text)) {
    return 'tess_control';
  }
  if (/\bgl_TessCoord\b/.test(text)) {
    return 'tess_evaluation';
  }
  if (/\bEmitVertex\s*\(|\bmax_vertices\b/.test(text)) {
    return 'geometry';
  }
  if (/\btraceRayEXT\b|\bgl_LaunchIDEXT\b/.test(text) && /\brayPayloadEXT\b/.test(text)) {
    return 'raygen';
  }
  if (/\breportIntersectionEXT\b/.test(text)) {
    return 'intersection';
  }
  if (/\bignoreIntersectionEXT\b|\bterminateRayEXT\b/.test(text)) {
    return 'anyhit';
  }
  if (/\brayPayloadInEXT\b/.test(text) && /\bhitAttributeEXT\b/.test(text)) {
    return 'closesthit';
  }
  if (/\brayPayloadInEXT\b/.test(text)) {
    return 'miss';
  }
  if (/\bcallableDataInEXT\b/.test(text)) {
    return 'callable';
  }
  if (/\bgl_FragCoord\b|\bgl_FragColor\b|\bgl_FragData\b|\bgl_FragDepth\b|\bdiscard\s*;|\bout\s+(?:(?:highp|mediump|lowp)\s+)?vec4\s+\w+\s*;/.test(text) && !/\bgl_Position\s*=/.test(text)) {
    return 'fragment';
  }
  if (/\bgl_Position\s*=|\bgl_VertexID\b|\bgl_VertexIndex\b|\bgl_InstanceID\b/.test(text)) {
    return 'vertex';
  }
  return 'unknown';
}

/** True when the text plausibly is GLSL (used for ambiguous extensions like `.com`, `.vs`, `.h`). */
export function looksLikeGlsl(text: string): boolean {
  if (text.includes('\u0000')) {
    return false;
  }
  return /^\s*#\s*version\b/m.test(text) || /\blayout\s*\(/.test(text) || /\bvoid\s+main\s*\(/.test(text) || /\bgl_[A-Z]\w*/.test(text);
}

export type StageSource = 'pragma' | 'filename' | 'extension' | 'content' | 'unknown';

export function inferStage(fileName: string | null, text: string): { stage: ShaderStage; source: StageSource } {
  const marker = stageFromMarker(text);
  if (marker) {
    return { stage: marker, source: 'pragma' };
  }
  if (fileName) {
    const byName = stageFromFileName(fileName);
    if (byName) {
      return { stage: byName.stage, source: byName.viaDoubleExtension ? 'filename' : 'extension' };
    }
  }
  const sniffed = sniffStage(text);
  return sniffed === 'unknown' ? { stage: 'unknown', source: 'unknown' } : { stage: sniffed, source: 'content' };
}
