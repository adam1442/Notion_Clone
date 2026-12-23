// Built-in variables and constants.
//   variable row:  `availability | qualifier type name | description`   (`name[]` = implicitly sized array)
//   constant row:  `name value availability`
import { arrayOf, builtinType, FLOAT, scalar } from '../types/model';
import type { GType, StructField } from '../types/model';

export interface BuiltinVariable {
  name: string;
  qualifier: 'in' | 'out' | 'inout' | 'const' | 'uniform';
  type: GType;
  typeName: string;
  availability: string;
  doc: string;
  url: string;
  /** Present for constants. */
  value?: number;
}

const PER_VERTEX_FIELDS: Array<[string, GType]> = [
  ['gl_Position', builtinType('vec4') as GType],
  ['gl_PointSize', FLOAT],
  ['gl_ClipDistance', arrayOf(FLOAT, null)],
  ['gl_CullDistance', arrayOf(FLOAT, null)],
];

const perVertex: GType = {
  kind: 'struct',
  name: 'gl_PerVertex',
  id: -2,
  fields: PER_VERTEX_FIELDS.map(([name, type]): StructField => ({ name, type, qualifiers: [] })),
};

const meshPerPrimitive: GType = {
  kind: 'struct',
  name: 'gl_MeshPerPrimitiveEXT',
  id: -3,
  fields: ['gl_PrimitiveID', 'gl_Layer', 'gl_ViewportIndex', 'gl_PrimitiveShadingRateEXT']
    .map((name): StructField => ({ name, type: scalar('int'), qualifiers: [] }))
    .concat({ name: 'gl_CullPrimitiveEXT', type: scalar('bool'), qualifiers: [] }),
};

const depthRange: GType = {
  kind: 'struct',
  name: 'gl_DepthRangeParameters',
  id: -4,
  fields: ['near', 'far', 'diff'].map((name): StructField => ({ name, type: FLOAT, qualifiers: [] })),
};

const STRUCTS: Record<string, GType> = { gl_PerVertex: perVertex, gl_MeshPerPrimitiveEXT: meshPerPrimitive, gl_DepthRangeParameters: depthRange };

const RT = '- ext=GL_EXT_ray_tracing';
const HIT = `${RT} stage=rint,rahit,rchit`;
const SG = '- ext=GL_KHR_shader_subgroup_basic';
const BALLOT = '- ext=GL_KHR_shader_subgroup_ballot';
const COMPAT = 'until=140 dep=130 vk=never';

const VARIABLES = `
110 es100 stage=vert,tese,geom | out vec4 gl_Position | Clip space position of the vertex.
110 es100 stage=vert,tese,geom | out float gl_PointSize | Rasterised point diameter in pixels.
130 ext=GL_EXT_clip_cull_distance stage=vert,tese,geom,frag | out float gl_ClipDistance[] | Signed distances for user clipping planes.
450 ext=GL_ARB_cull_distance,GL_EXT_clip_cull_distance stage=vert,tese,geom,frag | out float gl_CullDistance[] | Signed distances for primitive culling.
130 es300 stage=vert vk=never | in int gl_VertexID | Index of the current vertex in the draw (OpenGL).
140 es300 stage=vert vk=never | in int gl_InstanceID | Index of the current instance, starting at 0 (OpenGL).
140 es310 stage=vert vk=only | in int gl_VertexIndex | Index of the current vertex including the base vertex (Vulkan).
140 es310 stage=vert vk=only | in int gl_InstanceIndex | Instance index including the base instance (Vulkan).
460 stage=vert | in int gl_BaseVertex | Base vertex of the draw command.
460 stage=vert | in int gl_BaseInstance | Base instance of the draw command.
460 stage=vert,task,mesh | in int gl_DrawID | Index of the draw within a multi-draw.
- ext=GL_ARB_shader_draw_parameters stage=vert | in int gl_BaseVertexARB | Base vertex of the draw command.
- ext=GL_ARB_shader_draw_parameters stage=vert | in int gl_BaseInstanceARB | Base instance of the draw command.
- ext=GL_ARB_shader_draw_parameters stage=vert | in int gl_DrawIDARB | Index of the draw within a multi-draw.
150 es320 ext=GL_EXT_geometry_shader,GL_EXT_tessellation_shader stage=geom,tess | in gl_PerVertex gl_in[] | Per-vertex data of the input primitive.
400 es320 ext=GL_EXT_tessellation_shader,GL_ARB_tessellation_shader stage=tesc | out gl_PerVertex gl_out[] | Per-vertex data of the output patch.
150 es320 ext=GL_EXT_geometry_shader stage=geom | in int gl_PrimitiveIDIn | Id of the input primitive.
150 es320 ext=GL_EXT_geometry_shader,GL_EXT_tessellation_shader,GL_EXT_ray_tracing stage=geom,tess,frag,rint,rahit,rchit | inout int gl_PrimitiveID | Id of the current primitive.
400 es320 ext=GL_ARB_gpu_shader5,GL_ARB_tessellation_shader,GL_EXT_tessellation_shader,GL_EXT_geometry_shader stage=geom,tesc | in int gl_InvocationID | Instance of the geometry shader or output vertex of the control shader.
150 es320 ext=GL_ARB_viewport_array,GL_ARB_shader_viewport_layer_array,GL_EXT_geometry_shader,GL_EXT_shader_viewport_index_layer stage=geom,frag,vert,tese | inout int gl_Layer | Framebuffer layer to render to.
410 ext=GL_ARB_viewport_array,GL_ARB_shader_viewport_layer_array,GL_OES_viewport_array stage=geom,frag,vert,tese | inout int gl_ViewportIndex | Viewport to render to.
400 es320 ext=GL_ARB_tessellation_shader,GL_EXT_tessellation_shader stage=tess | in int gl_PatchVerticesIn | Number of vertices in the input patch.
400 es320 ext=GL_ARB_tessellation_shader,GL_EXT_tessellation_shader stage=tess | inout float gl_TessLevelOuter[4] | Outer tessellation levels of the patch.
400 es320 ext=GL_ARB_tessellation_shader,GL_EXT_tessellation_shader stage=tess | inout float gl_TessLevelInner[2] | Inner tessellation levels of the patch.
400 es320 ext=GL_ARB_tessellation_shader,GL_EXT_tessellation_shader stage=tese | in vec3 gl_TessCoord | Position of the vertex within the tessellated patch.
110 es100 stage=frag | in vec4 gl_FragCoord | Window space position of the fragment (x, y, z, 1/w).
110 es100 stage=frag | in bool gl_FrontFacing | True for fragments of front-facing primitives.
120 es100 stage=frag | in vec2 gl_PointCoord | Coordinate within a point sprite, in [0, 1].
110 es300 stage=frag | out float gl_FragDepth | Depth written by the fragment shader.
400 es320 ext=GL_ARB_sample_shading,GL_OES_sample_variables stage=frag | in int gl_SampleID | Index of the sample being shaded.
400 es320 ext=GL_ARB_sample_shading,GL_OES_sample_variables stage=frag | in vec2 gl_SamplePosition | Position of the current sample within the pixel.
400 es320 ext=GL_ARB_sample_shading,GL_OES_sample_variables stage=frag | out int gl_SampleMask[] | Coverage mask written by the shader.
400 es320 ext=GL_ARB_gpu_shader5,GL_OES_sample_variables stage=frag | in int gl_SampleMaskIn[] | Coverage mask of the incoming fragment.
450 es310 ext=GL_ARB_ES3_1_compatibility stage=frag | in bool gl_HelperInvocation | True for helper invocations that exist only to compute derivatives.
- ext=GL_ARB_shader_stencil_export stage=frag | out int gl_FragStencilRefARB | Stencil reference written by the shader.
- ext=GL_EXT_fragment_shader_barycentric stage=frag | in vec3 gl_BaryCoordEXT | Perspective correct barycentric coordinates.
- ext=GL_EXT_fragment_shader_barycentric stage=frag | in vec3 gl_BaryCoordNoPerspEXT | Linear barycentric coordinates.
- ext=GL_EXT_fragment_shading_rate stage=frag | in int gl_ShadingRateEXT | Shading rate of the fragment.
- ext=GL_EXT_fragment_shading_rate stage=vert,geom,mesh | out int gl_PrimitiveShadingRateEXT | Shading rate of the primitive.
- ext=GL_EXT_multiview,GL_OVR_multiview | in int gl_ViewIndex | Index of the view being rendered (multiview).
- ext=GL_EXT_device_group | in int gl_DeviceIndex | Index of the executing device in a device group.
110 es100 until=150 esuntil=300 dep=130 stage=frag vk=never | out vec4 gl_FragColor | Legacy colour output; declare an 'out vec4' instead.
110 es100 until=150 esuntil=300 dep=130 stage=frag vk=never | out vec4 gl_FragData[] | Legacy multiple render target outputs.
- ext=GL_EXT_frag_depth stage=frag | out float gl_FragDepthEXT | Depth output for GLSL ES 1.00.
430 es310 ext=GL_ARB_compute_shader,GL_EXT_mesh_shader stage=computelike | in uvec3 gl_NumWorkGroups | Number of work groups of the dispatch.
430 es310 ext=GL_ARB_compute_shader,GL_EXT_mesh_shader stage=computelike | in uvec3 gl_WorkGroupID | Id of this work group.
430 es310 ext=GL_ARB_compute_shader,GL_EXT_mesh_shader stage=computelike | in uvec3 gl_LocalInvocationID | Position of the invocation inside its work group.
430 es310 ext=GL_ARB_compute_shader,GL_EXT_mesh_shader stage=computelike | in uvec3 gl_GlobalInvocationID | Position of the invocation in the whole dispatch.
430 es310 ext=GL_ARB_compute_shader,GL_EXT_mesh_shader stage=computelike | in uint gl_LocalInvocationIndex | Flattened index inside the work group.
430 es310 ext=GL_ARB_compute_shader,GL_EXT_mesh_shader stage=computelike | const uvec3 gl_WorkGroupSize | The local size declared by the shader.
${SG} | in uint gl_SubgroupSize | Number of invocations in a subgroup.
${SG} | in uint gl_SubgroupInvocationID | Id of this invocation within its subgroup.
${SG} stage=computelike | in uint gl_NumSubgroups | Number of subgroups in the work group.
${SG} stage=computelike | in uint gl_SubgroupID | Id of the subgroup within the work group.
${BALLOT} | in uvec4 gl_SubgroupEqMask | Ballot with only this invocation set.
${BALLOT} | in uvec4 gl_SubgroupGeMask | Ballot of invocations with id >= this one.
${BALLOT} | in uvec4 gl_SubgroupGtMask | Ballot of invocations with id > this one.
${BALLOT} | in uvec4 gl_SubgroupLeMask | Ballot of invocations with id <= this one.
${BALLOT} | in uvec4 gl_SubgroupLtMask | Ballot of invocations with id < this one.
${RT} stage=rt | in uvec3 gl_LaunchIDEXT | Ray generation launch coordinate.
${RT} stage=rt | in uvec3 gl_LaunchSizeEXT | Dimensions of the ray launch.
${HIT} | in int gl_InstanceCustomIndexEXT | Application defined index of the hit instance.
${HIT} | in int gl_InstanceID | Index of the hit instance in the top level structure.
${HIT} | in int gl_GeometryIndexEXT | Geometry index within the bottom level structure.
${RT} stage=rint,rahit,rchit,rmiss | in vec3 gl_WorldRayOriginEXT | World space origin of the ray.
${RT} stage=rint,rahit,rchit,rmiss | in vec3 gl_WorldRayDirectionEXT | World space direction of the ray.
${HIT} | in vec3 gl_ObjectRayOriginEXT | Object space origin of the ray.
${HIT} | in vec3 gl_ObjectRayDirectionEXT | Object space direction of the ray.
${RT} stage=rint,rahit,rchit,rmiss | in float gl_RayTminEXT | Minimum ray distance.
${RT} stage=rint,rahit,rchit,rmiss | in float gl_RayTmaxEXT | Current maximum ray distance.
${RT} stage=rint,rahit,rchit,rmiss | in uint gl_IncomingRayFlagsEXT | Flags passed to the trace call.
${RT} stage=rahit,rchit | in float gl_HitTEXT | Distance to the hit.
${RT} stage=rahit,rchit | in uint gl_HitKindEXT | Kind of hit reported by the intersection stage.
${HIT} | in mat4x3 gl_ObjectToWorldEXT | Object to world transform of the hit instance.
${HIT} | in mat4x3 gl_WorldToObjectEXT | World to object transform of the hit instance.
${HIT} | in mat3x4 gl_ObjectToWorld3x4EXT | Transposed object to world transform.
${HIT} | in mat3x4 gl_WorldToObject3x4EXT | Transposed world to object transform.
- ext=GL_EXT_mesh_shader stage=mesh | out gl_PerVertex gl_MeshVerticesEXT[] | Vertices written by the mesh shader.
- ext=GL_EXT_mesh_shader stage=mesh | out uint gl_PrimitivePointIndicesEXT[] | Vertex indices of output points.
- ext=GL_EXT_mesh_shader stage=mesh | out uvec2 gl_PrimitiveLineIndicesEXT[] | Vertex indices of output lines.
- ext=GL_EXT_mesh_shader stage=mesh | out uvec3 gl_PrimitiveTriangleIndicesEXT[] | Vertex indices of output triangles.
- ext=GL_EXT_mesh_shader stage=mesh | out gl_MeshPerPrimitiveEXT gl_MeshPrimitivesEXT[] | Per-primitive outputs of the mesh shader.
110 es100 | uniform gl_DepthRangeParameters gl_DepthRange | The current depth range.
420 es320 ext=GL_ARB_shading_language_420pack,GL_OES_sample_variables vk=never | uniform int gl_NumSamples | Number of samples of the framebuffer.
110 ${COMPAT} stage=vert | in vec4 gl_Vertex | Fixed-function vertex position attribute.
110 ${COMPAT} stage=vert | in vec3 gl_Normal | Fixed-function normal attribute.
110 ${COMPAT} stage=vert | in vec4 gl_Color | Fixed-function primary colour.
110 ${COMPAT} stage=vert | in vec4 gl_SecondaryColor | Fixed-function secondary colour.
110 ${COMPAT} stage=vert | in vec4 gl_MultiTexCoord0 | Fixed-function texture coordinate 0.
110 ${COMPAT} stage=vert | in vec4 gl_MultiTexCoord1 | Fixed-function texture coordinate 1.
110 ${COMPAT} stage=vert | in float gl_FogCoord | Fixed-function fog coordinate.
110 ${COMPAT} | uniform mat4 gl_ModelViewMatrix | Fixed-function model-view matrix.
110 ${COMPAT} | uniform mat4 gl_ProjectionMatrix | Fixed-function projection matrix.
110 ${COMPAT} | uniform mat4 gl_ModelViewProjectionMatrix | Fixed-function combined matrix.
110 ${COMPAT} | uniform mat3 gl_NormalMatrix | Fixed-function normal matrix.
110 ${COMPAT} | uniform mat4 gl_TextureMatrix[] | Fixed-function texture matrices.
110 ${COMPAT} stage=vert,frag | inout vec4 gl_TexCoord[] | Legacy texture coordinate varyings.
110 ${COMPAT} stage=vert,frag | inout float gl_FogFragCoord | Legacy fog coordinate varying.
110 ${COMPAT} stage=vert | out vec4 gl_FrontColor | Legacy front colour output.
110 ${COMPAT} stage=vert | out vec4 gl_BackColor | Legacy back colour output.
110 ${COMPAT} stage=vert | out vec4 gl_ClipVertex | Legacy clip vertex.
`;

const CONSTANTS = `
gl_MaxVertexAttribs 16 110 es100
gl_MaxVertexUniformVectors 256 410 es100
gl_MaxVertexUniformComponents 1024 130
gl_MaxVertexOutputComponents 64 150
gl_MaxVertexOutputVectors 16 - es300
gl_MaxVaryingComponents 60 130
gl_MaxVaryingVectors 15 410 es100
gl_MaxVaryingFloats 60 110
gl_MaxVertexTextureImageUnits 16 110 es100
gl_MaxCombinedTextureImageUnits 80 110 es100
gl_MaxTextureImageUnits 16 110 es100
gl_MaxFragmentUniformComponents 1024 130
gl_MaxFragmentUniformVectors 256 410 es100
gl_MaxFragmentInputComponents 128 150
gl_MaxFragmentInputVectors 15 - es300
gl_MaxDrawBuffers 8 110 es100
gl_MaxDualSourceDrawBuffers 1 330
gl_MaxClipDistances 8 130
gl_MaxCullDistances 8 450
gl_MaxCombinedClipAndCullDistances 8 450
gl_MaxGeometryInputComponents 64 150 es320
gl_MaxGeometryOutputComponents 128 150 es320
gl_MaxGeometryTextureImageUnits 16 150 es320
gl_MaxGeometryOutputVertices 256 150 es320
gl_MaxGeometryTotalOutputComponents 1024 150 es320
gl_MaxGeometryUniformComponents 1024 150 es320
gl_MaxGeometryVaryingComponents 64 150
gl_MaxTessControlInputComponents 128 400 es320
gl_MaxTessControlOutputComponents 128 400 es320
gl_MaxTessControlTextureImageUnits 16 400 es320
gl_MaxTessControlUniformComponents 1024 400 es320
gl_MaxTessControlTotalOutputComponents 4096 400 es320
gl_MaxTessEvaluationInputComponents 128 400 es320
gl_MaxTessEvaluationOutputComponents 128 400 es320
gl_MaxTessEvaluationTextureImageUnits 16 400 es320
gl_MaxTessEvaluationUniformComponents 1024 400 es320
gl_MaxTessPatchComponents 120 400 es320
gl_MaxPatchVertices 32 400 es320
gl_MaxTessGenLevel 64 400 es320
gl_MaxViewports 16 410
gl_MaxProgramTexelOffset 7 130 es300
gl_MinProgramTexelOffset -8 130 es300
gl_MaxImageUnits 8 420 es310
gl_MaxSamples 4 430 es320
gl_MaxImageSamples 0 420
gl_MaxCombinedImageUnitsAndFragmentOutputs 8 420
gl_MaxCombinedShaderOutputResources 8 430 es310
gl_MaxVertexImageUniforms 0 420 es310
gl_MaxTessControlImageUniforms 0 420 es320
gl_MaxTessEvaluationImageUniforms 0 420 es320
gl_MaxGeometryImageUniforms 0 420 es320
gl_MaxFragmentImageUniforms 8 420 es310
gl_MaxCombinedImageUniforms 8 420 es310
gl_MaxComputeImageUniforms 8 420 es310
gl_MaxComputeUniformComponents 1024 430 es310
gl_MaxComputeTextureImageUnits 16 430 es310
gl_MaxComputeAtomicCounters 8 430 es310
gl_MaxComputeAtomicCounterBuffers 1 430 es310
gl_MaxVertexAtomicCounters 0 420 es310
gl_MaxFragmentAtomicCounters 8 420 es310
gl_MaxCombinedAtomicCounters 8 420 es310
gl_MaxAtomicCounterBindings 1 420 es310
gl_MaxVertexAtomicCounterBuffers 0 420 es310
gl_MaxFragmentAtomicCounterBuffers 1 420 es310
gl_MaxCombinedAtomicCounterBuffers 1 420 es310
gl_MaxAtomicCounterBufferSize 32 420 es310
gl_MaxTransformFeedbackBuffers 4 440
gl_MaxTransformFeedbackInterleavedComponents 64 440
gl_MaxTextureUnits 2 110 until=140
gl_MaxTextureCoords 8 110 until=140
gl_MaxClipPlanes 8 110 until=140
gl_MaxLights 8 110 until=140
gl_RayFlagsNoneEXT 0 - ext=GL_EXT_ray_tracing,GL_EXT_ray_query
gl_RayFlagsOpaqueEXT 1 - ext=GL_EXT_ray_tracing,GL_EXT_ray_query
gl_RayFlagsNoOpaqueEXT 2 - ext=GL_EXT_ray_tracing,GL_EXT_ray_query
gl_RayFlagsTerminateOnFirstHitEXT 4 - ext=GL_EXT_ray_tracing,GL_EXT_ray_query
gl_RayFlagsSkipClosestHitShaderEXT 8 - ext=GL_EXT_ray_tracing,GL_EXT_ray_query
gl_RayFlagsCullBackFacingTrianglesEXT 16 - ext=GL_EXT_ray_tracing,GL_EXT_ray_query
gl_RayFlagsCullFrontFacingTrianglesEXT 32 - ext=GL_EXT_ray_tracing,GL_EXT_ray_query
gl_RayFlagsCullOpaqueEXT 64 - ext=GL_EXT_ray_tracing,GL_EXT_ray_query
gl_RayFlagsCullNoOpaqueEXT 128 - ext=GL_EXT_ray_tracing,GL_EXT_ray_query
gl_RayFlagsSkipTrianglesEXT 256 - ext=GL_EXT_ray_tracing,GL_EXT_ray_query
gl_RayFlagsSkipAABBEXT 512 - ext=GL_EXT_ray_tracing,GL_EXT_ray_query
gl_HitKindFrontFacingTriangleEXT 254 - ext=GL_EXT_ray_tracing,GL_EXT_ray_query
gl_HitKindBackFacingTriangleEXT 255 - ext=GL_EXT_ray_tracing,GL_EXT_ray_query
gl_RayQueryCommittedIntersectionNoneEXT 0 - ext=GL_EXT_ray_query
gl_RayQueryCommittedIntersectionTriangleEXT 1 - ext=GL_EXT_ray_query
gl_RayQueryCommittedIntersectionGeneratedEXT 2 - ext=GL_EXT_ray_query
gl_RayQueryCandidateIntersectionTriangleEXT 0 - ext=GL_EXT_ray_query
gl_RayQueryCandidateIntersectionAABBEXT 1 - ext=GL_EXT_ray_query
`;

/** Guaranteed minimum for limits that are not GLSL constants (used by size checks). */
export const LIMITS = { uniformBlockSize: 16384, pushConstantSize: 128, computeInvocations: 1024, computeSize: [1024, 1024, 64] } as const;

const PAGE = 'https://registry.khronos.org/OpenGL-Refpages/gl4/html/';
const SPEC = 'https://registry.khronos.org/OpenGL/specs/gl/GLSLangSpec.4.60.html#built-in-constants';

let index: Map<string, BuiltinVariable[]> | null = null;

/** Built-in variables and constants by name (a name can exist with different shapes in different stages). */
export function builtinVariables(): ReadonlyMap<string, readonly BuiltinVariable[]> {
  if (index) {
    return index;
  }
  index = new Map();
  const add = (variable: BuiltinVariable): void => {
    const list = index?.get(variable.name);
    if (list) {
      list.push(variable);
    } else {
      index?.set(variable.name, [variable]);
    }
  };
  for (const line of VARIABLES.split('\n')) {
    if (line === '') {
      continue;
    }
    const [availability, declaration, doc] = line.split(' | ');
    const [qualifier, baseName, rawName] = declaration.split(' ');
    const array = /^(\w+)\[(\d*)\]$/.exec(rawName);
    const name = array ? array[1] : rawName;
    const base = STRUCTS[baseName] ?? (builtinType(baseName) as GType);
    add({
      name,
      qualifier: qualifier as BuiltinVariable['qualifier'],
      type: array ? arrayOf(base, array[2] ? Number(array[2]) : null) : base,
      typeName: array ? `${baseName}[${array[2]}]` : baseName,
      availability,
      doc,
      url: `${PAGE}${name}.xhtml`,
    });
  }
  for (const line of CONSTANTS.split('\n')) {
    if (line === '') {
      continue;
    }
    const [name, value, ...availability] = line.split(' ');
    const unsigned = /^gl_(RayFlags|HitKind|RayQuery)/.test(name);
    add({
      name,
      qualifier: 'const',
      type: scalar(unsigned ? 'uint' : 'int'),
      typeName: unsigned ? 'uint' : 'int',
      availability: availability.join(' '),
      doc: `Implementation limit; ${value} is the value the specification guarantees or a typical minimum.`,
      url: SPEC,
      value: Number(value),
    });
  }
  return index;
}

/** The variable called `name` as seen by a stage, preferring a declaration that lists the stage. */
export function builtinVariableFor(name: string, matches: (availability: string) => boolean): BuiltinVariable | null {
  const list = builtinVariables().get(name);
  return list ? (list.find((variable) => matches(variable.availability)) ?? list[0]) : null;
}
