// "New Shader File" and "Create Paired Shader" skeletons (pure).
import type { ShaderStage } from '../engine/targets';

export interface ShaderTemplate {
  id: string;
  label: string;
  extension: string;
  stage: ShaderStage;
  source: string;
}

const gl = (body: string): string => `#version 460 core\n\n${body}`;
const vk = (body: string): string => `#version 460\n\n${body}`;
const ray = (body: string): string => `#version 460\n#extension GL_EXT_ray_tracing : require\n\n${body}`;
const main = (body = ''): string => `void main()\n{\n${body ? `    ${body}\n` : ''}}\n`;

const t = (id: string, label: string, extension: string, stage: ShaderStage, source: string): ShaderTemplate => ({ id, label, extension, stage, source });

export const SHADER_TEMPLATES: readonly ShaderTemplate[] = [
  t('vertex', 'Vertex shader', 'vert', 'vertex', gl(`layout(location = 0) in vec3 aPosition;\n\nuniform mat4 uModelViewProjection;\n\n${main('gl_Position = uModelViewProjection * vec4(aPosition, 1.0);')}`)),
  t('fragment', 'Fragment shader', 'frag', 'fragment', gl(`layout(location = 0) out vec4 outColor;\n\n${main('outColor = vec4(1.0);')}`)),
  t('compute', 'Compute shader', 'comp', 'compute', gl(`layout(local_size_x = 8, local_size_y = 8, local_size_z = 1) in;\n\n${main()}`)),
  t('geometry', 'Geometry shader', 'geom', 'geometry', gl(`layout(triangles) in;\nlayout(triangle_strip, max_vertices = 3) out;\n\n${main('for (int i = 0; i < 3; ++i)\n    {\n        gl_Position = gl_in[i].gl_Position;\n        EmitVertex();\n    }\n    EndPrimitive();')}`)),
  t('tesc', 'Tessellation control shader', 'tesc', 'tess_control', gl(`layout(vertices = 3) out;\n\n${main('gl_out[gl_InvocationID].gl_Position = gl_in[gl_InvocationID].gl_Position;\n    gl_TessLevelInner[0] = 1.0;\n    gl_TessLevelOuter[0] = 1.0;\n    gl_TessLevelOuter[1] = 1.0;\n    gl_TessLevelOuter[2] = 1.0;')}`)),
  t('tese', 'Tessellation evaluation shader', 'tese', 'tess_evaluation', gl(`layout(triangles, equal_spacing, ccw) in;\n\n${main('gl_Position = gl_TessCoord.x * gl_in[0].gl_Position + gl_TessCoord.y * gl_in[1].gl_Position + gl_TessCoord.z * gl_in[2].gl_Position;')}`)),
  t('mesh', 'Mesh shader (Vulkan)', 'mesh', 'mesh', vk(`#extension GL_EXT_mesh_shader : require\n\nlayout(local_size_x = 1) in;\nlayout(triangles, max_vertices = 3, max_primitives = 1) out;\n\n${main('SetMeshOutputsEXT(3, 1);\n    gl_MeshVerticesEXT[0].gl_Position = vec4(-0.5, -0.5, 0.0, 1.0);\n    gl_MeshVerticesEXT[1].gl_Position = vec4(0.5, -0.5, 0.0, 1.0);\n    gl_MeshVerticesEXT[2].gl_Position = vec4(0.0, 0.5, 0.0, 1.0);\n    gl_PrimitiveTriangleIndicesEXT[0] = uvec3(0, 1, 2);')}`)),
  t('task', 'Task shader (Vulkan)', 'task', 'task', vk(`#extension GL_EXT_mesh_shader : require\n\nlayout(local_size_x = 1) in;\n\n${main('EmitMeshTasksEXT(1, 1, 1);')}`)),
  t('rgen', 'Ray generation shader (Vulkan)', 'rgen', 'raygen', ray(`layout(set = 0, binding = 0) uniform accelerationStructureEXT uScene;\nlayout(set = 0, binding = 1, rgba8) uniform image2D uImage;\nlayout(location = 0) rayPayloadEXT vec3 payload;\n\n${main('vec2 uv = (vec2(gl_LaunchIDEXT.xy) + 0.5) / vec2(gl_LaunchSizeEXT.xy);\n    traceRayEXT(uScene, gl_RayFlagsOpaqueEXT, 0xFF, 0, 0, 0, vec3(uv, -1.0), 0.001, vec3(0.0, 0.0, 1.0), 100.0, 0);\n    imageStore(uImage, ivec2(gl_LaunchIDEXT.xy), vec4(payload, 1.0));')}`)),
  t('rchit', 'Closest-hit shader (Vulkan)', 'rchit', 'closesthit', ray(`layout(location = 0) rayPayloadInEXT vec3 payload;\n\n${main('payload = vec3(1.0);')}`)),
  t('rahit', 'Any-hit shader (Vulkan)', 'rahit', 'anyhit', ray(main())),
  t('rmiss', 'Miss shader (Vulkan)', 'rmiss', 'miss', ray(`layout(location = 0) rayPayloadInEXT vec3 payload;\n\n${main('payload = vec3(0.0);')}`)),
  t('include', 'Include file', 'glsl', 'unknown', '#ifndef COMMON_GLSL\n#define COMMON_GLSL\n\n#endif // COMMON_GLSL\n'),
];

/** The stage that usually goes with `stage`, used to scaffold the other half of a program. */
export function pairedStage(stage: ShaderStage): ShaderStage | null {
  const pairs: Partial<Record<ShaderStage, ShaderStage>> = { vertex: 'fragment', fragment: 'vertex', tess_control: 'tess_evaluation', tess_evaluation: 'tess_control', task: 'mesh', mesh: 'fragment', geometry: 'vertex', raygen: 'miss' };
  return pairs[stage] ?? null;
}
