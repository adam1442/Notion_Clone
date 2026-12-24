// Snippets with `${n:placeholder}` / `$0` tab stops, filtered by stage, API and version.
import type { ShaderStage, ShaderTarget } from '../targets';
import { availabilityStatus } from './availability';

export interface Snippet {
  prefix: string;
  label: string;
  body: string;
  /** Where the snippet may be offered. */
  scope: 'global' | 'statement';
  stages: ShaderStage[] | null;
  availability: string;
}

const snippet = (prefix: string, label: string, body: string, options: Partial<Snippet> = {}): Snippet => ({ prefix, label, body, scope: 'global', stages: null, availability: '110 es100', ...options });

const MODERN = '130 es300';
const UBO = '420 es310';
const VK: Partial<Snippet> = { availability: '140 es310 vk=only' };
const main = (inner: string): string => `void main()\n{\n\t${inner}\n}`;

const SKELETONS: Array<[ShaderStage, string, string]> = [
  ['vertex', '330 es300 vk=never', `layout(location = 0) in vec3 aPosition;\n\nuniform mat4 uModelViewProjection;\n\n${main('gl_Position = uModelViewProjection * vec4(aPosition, 1.0);$0')}`],
  ['vertex', '140 es310 vk=only', `layout(location = 0) in vec3 inPosition;\n\nlayout(set = 0, binding = 0) uniform Camera {\n\tmat4 viewProjection;\n};\n\n${main('gl_Position = viewProjection * vec4(inPosition, 1.0);$0')}`],
  ['vertex', '110 es100 until=140 esuntil=300 vk=never', `attribute vec3 aPosition;\nuniform mat4 uModelViewProjection;\n\n${main('gl_Position = uModelViewProjection * vec4(aPosition, 1.0);$0')}`],
  ['fragment', '330 es300', `layout(location = 0) out vec4 outColor;\n\n${main('outColor = vec4(${1:1.0, 0.0, 1.0}, 1.0);$0')}`],
  ['fragment', '110 es100 until=140 esuntil=300 vk=never', main('gl_FragColor = vec4(${1:1.0, 0.0, 1.0}, 1.0);$0')],
  ['geometry', '150 es320', `layout(triangles) in;\nlayout(triangle_strip, max_vertices = 3) out;\n\n${main('for (int i = 0; i < 3; i++) {\n\t\tgl_Position = gl_in[i].gl_Position;\n\t\tEmitVertex();\n\t}\n\tEndPrimitive();$0')}`],
  ['tess_control', '400 es320', `layout(vertices = 3) out;\n\n${main('gl_out[gl_InvocationID].gl_Position = gl_in[gl_InvocationID].gl_Position;\n\tgl_TessLevelOuter[0] = ${1:4.0};\n\tgl_TessLevelOuter[1] = ${1:4.0};\n\tgl_TessLevelOuter[2] = ${1:4.0};\n\tgl_TessLevelInner[0] = ${1:4.0};$0')}`],
  ['tess_evaluation', '400 es320', `layout(triangles, equal_spacing, ccw) in;\n\n${main('gl_Position = gl_TessCoord.x * gl_in[0].gl_Position\n\t\t+ gl_TessCoord.y * gl_in[1].gl_Position\n\t\t+ gl_TessCoord.z * gl_in[2].gl_Position;$0')}`],
  ['compute', '430 es310', `layout(local_size_x = \${1:8}, local_size_y = \${2:8}, local_size_z = 1) in;\n\n${main('uvec2 id = gl_GlobalInvocationID.xy;$0')}`],
  ['mesh', '- ext=GL_EXT_mesh_shader', `layout(local_size_x = 1) in;\nlayout(triangles, max_vertices = 3, max_primitives = 1) out;\n\n${main('SetMeshOutputsEXT(3, 1);\n\tgl_MeshVerticesEXT[0].gl_Position = vec4(-0.5, -0.5, 0.0, 1.0);\n\tgl_MeshVerticesEXT[1].gl_Position = vec4(0.5, -0.5, 0.0, 1.0);\n\tgl_MeshVerticesEXT[2].gl_Position = vec4(0.0, 0.5, 0.0, 1.0);\n\tgl_PrimitiveTriangleIndicesEXT[0] = uvec3(0, 1, 2);$0')}`],
  ['task', '- ext=GL_EXT_mesh_shader', `layout(local_size_x = 1) in;\n\n${main('EmitMeshTasksEXT(${1:1}, 1, 1);$0')}`],
  ['raygen', '- ext=GL_EXT_ray_tracing', `layout(set = 0, binding = 0) uniform accelerationStructureEXT topLevel;\nlayout(set = 0, binding = 1, rgba8) uniform image2D outImage;\nlayout(location = 0) rayPayloadEXT vec3 payload;\n\n${main('vec2 uv = (vec2(gl_LaunchIDEXT.xy) + 0.5) / vec2(gl_LaunchSizeEXT.xy);\n\ttraceRayEXT(topLevel, gl_RayFlagsOpaqueEXT, 0xff, 0, 0, 0, vec3(uv, -1.0), 0.001, vec3(0.0, 0.0, 1.0), 1000.0, 0);\n\timageStore(outImage, ivec2(gl_LaunchIDEXT.xy), vec4(payload, 1.0));$0')}`],
  ['miss', '- ext=GL_EXT_ray_tracing', `layout(location = 0) rayPayloadInEXT vec3 payload;\n\n${main('payload = vec3(${1:0.1});$0')}`],
  ['closesthit', '- ext=GL_EXT_ray_tracing', `layout(location = 0) rayPayloadInEXT vec3 payload;\nhitAttributeEXT vec2 barycentrics;\n\n${main('payload = vec3(1.0 - barycentrics.x - barycentrics.y, barycentrics);$0')}`],
  ['anyhit', '- ext=GL_EXT_ray_tracing', main('ignoreIntersectionEXT;$0')],
  ['intersection', '- ext=GL_EXT_ray_tracing', main('reportIntersectionEXT(gl_RayTminEXT, 0);$0')],
  ['callable', '- ext=GL_EXT_ray_tracing', `layout(location = 0) callableDataInEXT vec4 data;\n\n${main('data = vec4(1.0);$0')}`],
];

const SNIPPETS: Snippet[] = [
  ...SKELETONS.map(([stage, availability, body]) => snippet('main', `${stage} shader skeleton`, body, { stages: [stage], availability })),
  snippet('version', '#version 460 core', '#version 460 core\n$0'),
  snippet('ubo', 'Uniform block', 'layout(std140, binding = ${1:0}) uniform ${2:Name} {\n\t$0\n};', { availability: UBO }),
  snippet('ubovk', 'Uniform block (Vulkan)', 'layout(set = ${1:0}, binding = ${2:0}, std140) uniform ${3:Name} {\n\t$0\n};', VK),
  snippet('ssbo', 'Storage buffer', 'layout(std430, binding = ${1:0}) buffer ${2:Name} {\n\t${3:float} data[];\n};', { availability: '430 es310' }),
  snippet('pushconstant', 'Push constant block', 'layout(push_constant) uniform ${1:Push} {\n\t$0\n} ${2:push};', VK),
  snippet('specconst', 'Specialisation constant', 'layout(constant_id = ${1:0}) const ${2:int} ${3:NAME} = ${4:1};', VK),
  snippet('precision', 'Default float precision', 'precision ${1|highp,mediump,lowp|} float;', { availability: '130 es100' }),
  snippet('struct', 'struct', 'struct ${1:Name} {\n\t$0\n};'),
  snippet('saturate', 'saturate()', 'float saturate(float v) { return clamp(v, 0.0, 1.0); }'),
  snippet('remap', 'remap()', 'float remap(float v, float inMin, float inMax, float outMin, float outMax)\n{\n\treturn outMin + (v - inMin) * (outMax - outMin) / (inMax - inMin);\n}'),
  snippet('luminance', 'luminance()', 'float luminance(vec3 color)\n{\n\treturn dot(color, vec3(0.2126, 0.7152, 0.0722));\n}'),
  snippet('gamma', 'Linear to sRGB', 'vec3 linearToSrgb(vec3 c)\n{\n\tvec3 low = c * 12.92;\n\tvec3 high = 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055;\n\treturn mix(low, high, step(vec3(0.0031308), c));\n}'),
  snippet('tonemap', 'ACES-like tone map', 'vec3 tonemap(vec3 x)\n{\n\treturn clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);\n}'),
  snippet('normalmap', 'Normal mapping', 'vec3 applyNormalMap(sampler2D map, vec2 uv, vec3 normal, vec3 tangent)\n{\n\tvec3 n = normalize(normal);\n\tvec3 t = normalize(tangent - n * dot(n, tangent));\n\tvec3 sampled = texture(map, uv).xyz * 2.0 - 1.0;\n\treturn normalize(mat3(t, cross(n, t), n) * sampled);\n}', { availability: MODERN }),
  snippet('pcf', 'PCF shadow kernel', 'float pcf(sampler2DShadow map, vec3 coord)\n{\n\tvec2 texel = 1.0 / vec2(textureSize(map, 0));\n\tfloat sum = 0.0;\n\tfor (int y = -1; y <= 1; y++) {\n\t\tfor (int x = -1; x <= 1; x++) {\n\t\t\tsum += texture(map, vec3(coord.xy + vec2(x, y) * texel, coord.z));\n\t\t}\n\t}\n\treturn sum / 9.0;\n}', { availability: MODERN }),
  snippet('shadertoy', 'ShaderToy wrapper', 'uniform vec3 iResolution;\nuniform float iTime;\nout vec4 outColor;\n\nvoid mainImage(out vec4 fragColor, in vec2 fragCoord)\n{\n\t$0\n}\n\nvoid main()\n{\n\tmainImage(outColor, gl_FragCoord.xy);\n}', { stages: ['fragment'], availability: MODERN }),
  snippet('debugPrintfEXT', 'debugPrintfEXT (validation layers)', 'debugPrintfEXT("${1:value = %f}", ${2:value});', { scope: 'statement', availability: '- ext=GL_EXT_debug_printf' }),
  snippet('if', 'if statement', 'if (${1:condition}) {\n\t$0\n}', { scope: 'statement' }),
  snippet('ifelse', 'if / else', 'if (${1:condition}) {\n\t$2\n} else {\n\t$0\n}', { scope: 'statement' }),
  snippet('for', 'for loop', 'for (int ${1:i} = 0; ${1:i} < ${2:count}; ${1:i}++) {\n\t$0\n}', { scope: 'statement' }),
  snippet('while', 'while loop', 'while (${1:condition}) {\n\t$0\n}', { scope: 'statement' }),
  snippet('do', 'do / while', 'do {\n\t$0\n} while (${1:condition});', { scope: 'statement' }),
  snippet('switch', 'switch', 'switch (${1:value}) {\ncase ${2:0}:\n\t$0\n\tbreak;\ndefault:\n\tbreak;\n}', { scope: 'statement', availability: MODERN }),
];

export function snippetsFor(target: ShaderTarget, scope: Snippet['scope']): Snippet[] {
  return SNIPPETS.filter((s) => s.scope === scope && (!s.stages || target.stage === 'unknown' || s.stages.includes(target.stage)) && availabilityStatus(s.availability, target) === 'ok');
}

export function allSnippets(): readonly Snippet[] {
  return SNIPPETS;
}
