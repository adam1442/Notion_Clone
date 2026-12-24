// Turns the built-in catalog into shaders that call every overload, so the Khronos reference compiler can veto
// signatures that do not exist. One call per line: a reported line number identifies the overload.
import { builtinFunctions, signatureText } from '../../engine/catalog/builtins';
import type { BuiltinOverload, BuiltinParameter } from '../../engine/catalog/builtins';

export interface OracleShader {
  name: string;
  stage: string;
  vulkan: boolean;
  text: string;
  /** Line number (1-based) → signature called there. */
  lines: Map<number, string>;
}

interface Group {
  name: string;
  stage: string;
  vulkan?: boolean;
  version: string;
  extensions?: string[];
  layout?: string;
  families: string[];
  only?: (o: BuiltinOverload) => boolean;
}

const subgroup = ['basic', 'vote', 'ballot', 'arithmetic', 'clustered', 'shuffle', 'shuffle_relative', 'quad'].map((n) => `GL_KHR_shader_subgroup_${n}`);
const COMPUTE = 'layout(local_size_x = 1) in;';
const sparse = (o: BuiltinOverload): boolean => o.availability.includes('sparse');
const legacy = (o: BuiltinOverload): boolean => /Lod/.test(o.name);

const GROUPS: Group[] = [
  { name: 'math', stage: 'frag', version: '460 core', families: ['angle', 'exponential', 'common', 'packing', 'geometric', 'matrix', 'relational', 'integer', 'derivative', 'interpolation', 'vote', 'atomic-memory'], only: (o) => o.name !== 'ftransform' && !o.availability.includes('atomic_float') },
  { name: 'texture', stage: 'frag', version: '460 core', families: ['texture'], only: (o) => !sparse(o) },
  { name: 'sparse', stage: 'frag', version: '460 core', extensions: ['GL_ARB_sparse_texture2', 'GL_ARB_sparse_texture_clamp'], families: ['texture'], only: sparse },
  { name: 'image', stage: 'frag', version: '460 core', families: ['image', 'image-atomic', 'atomic-counter'] },
  { name: 'sync', stage: 'comp', version: '460 core', layout: COMPUTE, families: ['synchronisation'] },
  { name: 'geometry', stage: 'geom', version: '460 core', layout: 'layout(points) in;\nlayout(points, max_vertices = 1) out;', families: ['geometry-shader'] },
  { name: 'subgroup', stage: 'comp', vulkan: true, version: '460', extensions: subgroup, layout: COMPUTE, families: ['subgroup-basic', 'subgroup-vote', 'subgroup-ballot', 'subgroup-shuffle', 'subgroup-quad', 'subgroup-arithmetic'], only: (o) => o.name !== 'subgroupBroadcast' },
  { name: 'rayquery', stage: 'comp', vulkan: true, version: '460', extensions: ['GL_EXT_ray_query'], layout: COMPUTE, families: ['ray-query'] },
  { name: 'raygen', stage: 'rgen', vulkan: true, version: '460', extensions: ['GL_EXT_ray_tracing'], families: ['ray-tracing'], only: (o) => ['traceRayEXT', 'executeCallableEXT'].includes(o.name) },
  { name: 'intersection', stage: 'rint', vulkan: true, version: '460', extensions: ['GL_EXT_ray_tracing'], families: ['ray-tracing'], only: (o) => o.name === 'reportIntersectionEXT' },
  { name: 'mesh', stage: 'mesh', vulkan: true, version: '460', extensions: ['GL_EXT_mesh_shader'], layout: `${COMPUTE}\nlayout(triangles, max_vertices = 3, max_primitives = 1) out;`, families: ['mesh'], only: (o) => o.name === 'SetMeshOutputsEXT' },
  { name: 'task', stage: 'task', vulkan: true, version: '460', extensions: ['GL_EXT_mesh_shader'], layout: COMPUTE, families: ['mesh'], only: (o) => o.name === 'EmitMeshTasksEXT' },
  { name: 'subpass', stage: 'frag', vulkan: true, version: '460', families: ['subpass'] },
  { name: 'legacy', stage: 'frag', version: '120', families: ['texture-legacy', 'noise'], only: (o) => !legacy(o) && !o.name.includes('Rect') },
  { name: 'legacy-lod', stage: 'vert', version: '120', extensions: ['GL_ARB_shader_texture_lod'], families: ['texture-legacy'], // glslang wants GL_ARB_shader_texture_lod for the 1D forms.
  only: (o) => legacy(o) && !o.name.includes('Rect') && !o.name.includes('1D') },
];

function buildShader(group: Group): OracleShader | null {
  const globals = new Map<string, string>();
  const locals = new Map<string, string>();
  let binding = 0;
  const declare = (map: Map<string, string>, name: string, text: string): string => {
    if (!map.has(name)) {
      map.set(name, text);
    }
    return name;
  };
  const argument = (overload: BuiltinOverload, p: BuiltinParameter): string => {
    const type = p.typeName;
    const vk = group.vulkan ? `layout(set = 0, binding = ${binding++}) ` : '';
    if (/^[iu]?image/.test(type)) {
      const atomic = overload.name.startsWith('imageAtomic');
      const prefix = type.startsWith('image') ? 'f' : type[0];
      const format = `${atomic ? 'r32' : 'rgba32'}${prefix === 'f' ? 'f' : prefix === 'i' ? 'i' : 'ui'}`;
      return declare(globals, `g_${type}_${format}`, `layout(${format}) uniform ${type} g_${type}_${format};`);
    }
    if (/^([iu]?sampler|[iu]?subpass|accelerationStructure)/.test(type)) {
      const attachment = type.includes('subpass') ? `layout(input_attachment_index = 0, set = 0, binding = ${binding++}) ` : vk;
      return declare(globals, `g_${type}`, `${attachment}uniform ${type} g_${type};`);
    }
    if (type === 'atomic_uint') {
      return declare(globals, 'g_counter', 'layout(binding = 0) uniform atomic_uint g_counter;');
    }
    if (type === 'rayQueryEXT') {
      return declare(locals, 'l_query', 'rayQueryEXT l_query;');
    }
    if (overload.family === 'atomic-memory' && p.qualifier === 'inout') {
      declare(globals, `b_${type}`, `layout(std430, binding = ${binding++}) buffer B_${type} { ${type} m_${type}; };`);
      return `m_${type}`;
    }
    if (p.name === 'interpolant') {
      return declare(globals, `i_${type}`, `in ${type} i_${type};`);
    }
    if (p.arraySize !== null) {
      return `${type}[](${Array.from({ length: p.arraySize }, () => `${type}(0)`).join(', ')})`;
    }
    // Offsets, components and location numbers must be constants.
    if (['offset', 'comp', 'payload', 'callable', 'stream', 'clusterSize', 'id', 'sample', 'committed'].includes(p.name)) {
      return type === 'int' ? '0' : type === 'uint' ? '1u' : `${type}(0)`;
    }
    return declare(locals, `l_${type}`, `${type} l_${type};`);
  };

  const calls: Array<[string, string]> = [];
  for (const overloads of builtinFunctions().values()) {
    for (const o of overloads) {
      if (!group.families.includes(o.family) || (group.only && !group.only(o))) {
        continue;
      }
      const args = o.params.map((p) => argument(o, p));
      calls.push([`  ${o.name}(${args.join(', ')});`, signatureText(o)]);
    }
  }
  if (calls.length === 0) {
    return null;
  }
  const head = [
    `#version ${group.version}`,
    ...(group.extensions ?? []).map((e) => `#extension ${e} : require`),
    ...(group.layout ? group.layout.split('\n') : []),
    ...(group.name === 'raygen' ? ['layout(location = 0) rayPayloadEXT int p;', 'layout(location = 0) callableDataEXT int c;'] : []),
    ...globals.values(),
    'void main() {',
    ...[...locals.values()].map((l) => `  ${l}`),
  ];
  const lines = new Map<number, string>();
  calls.forEach(([, signature], i) => lines.set(head.length + i + 1, signature));
  return { name: group.name, stage: group.stage, vulkan: !!group.vulkan, text: [...head, ...calls.map(([line]) => line), '}', ''].join('\n'), lines };
}

export function oracleShaders(): OracleShader[] {
  return GROUPS.flatMap((group) => buildShader(group) ?? []);
}
