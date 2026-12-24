// Catalog completeness and integrity; exact signatures are spot-checked against the specification.
import { describe, expect, it } from 'vitest';
import { availabilityStatus, parseAvailability } from '../../engine/catalog/availability';
import { builtinFunctions, signatureText } from '../../engine/catalog/builtins';
import { extensionDatabase } from '../../engine/catalog/extensions';
import { layoutEntries } from '../../engine/catalog/layouts';
import { allSnippets } from '../../engine/catalog/snippets';
import { builtinVariables } from '../../engine/catalog/variables';
import { diagnosticCatalog, explain } from '../../engine/checker/catalog';
import { Codes } from '../../engine';
import { build, problems } from './support';

const all = [...builtinFunctions().values()].flat();

const REQUIRED = `radians degrees sin cos tan asin acos atan sinh cosh tanh asinh acosh atanh
pow exp log exp2 log2 sqrt inversesqrt
abs sign floor trunc round roundEven ceil fract mod modf min max clamp mix step smoothstep isnan isinf floatBitsToInt floatBitsToUint intBitsToFloat uintBitsToFloat fma frexp ldexp
packUnorm2x16 packSnorm2x16 packUnorm4x8 packSnorm4x8 unpackUnorm2x16 unpackSnorm2x16 unpackUnorm4x8 unpackSnorm4x8 packHalf2x16 unpackHalf2x16 packDouble2x32 unpackDouble2x32
length distance dot cross normalize faceforward reflect refract
matrixCompMult outerProduct transpose determinant inverse
lessThan lessThanEqual greaterThan greaterThanEqual equal notEqual any all not
uaddCarry usubBorrow umulExtended imulExtended bitfieldExtract bitfieldInsert bitfieldReverse bitCount findLSB findMSB
texture textureProj textureLod textureOffset texelFetch texelFetchOffset textureProjOffset textureLodOffset textureProjLod textureProjLodOffset textureGrad textureGradOffset textureProjGrad textureProjGradOffset textureGather textureGatherOffset textureGatherOffsets textureSize textureQueryLod textureQueryLevels textureSamples
imageLoad imageStore imageSize imageSamples imageAtomicAdd imageAtomicMin imageAtomicMax imageAtomicAnd imageAtomicOr imageAtomicXor imageAtomicExchange imageAtomicCompSwap
atomicCounter atomicCounterIncrement atomicCounterDecrement atomicCounterAdd atomicCounterCompSwap
atomicAdd atomicMin atomicMax atomicAnd atomicOr atomicXor atomicExchange atomicCompSwap
EmitVertex EndPrimitive EmitStreamVertex EndStreamPrimitive
dFdx dFdy fwidth dFdxFine dFdyFine dFdxCoarse dFdyCoarse fwidthFine fwidthCoarse
interpolateAtCentroid interpolateAtSample interpolateAtOffset noise1 noise2 noise3 noise4
barrier memoryBarrier memoryBarrierAtomicCounter memoryBarrierBuffer memoryBarrierImage memoryBarrierShared groupMemoryBarrier
subgroupElect subgroupAll subgroupAny subgroupAllEqual subgroupBroadcast subgroupBallot subgroupShuffle subgroupShuffleUp subgroupQuadBroadcast subgroupAdd subgroupInclusiveMax subgroupExclusiveXor subgroupClusteredMul
traceRayEXT executeCallableEXT reportIntersectionEXT rayQueryInitializeEXT rayQueryProceedEXT rayQueryGetIntersectionTEXT SetMeshOutputsEXT EmitMeshTasksEXT subpassLoad helperInvocationEXT clockRealtimeEXT
texture2D texture2DProj texture2DLod textureCube shadow2D ftransform`.split(/\s+/);

const SIGNATURES = `float radians(float degrees)
vec3 sin(vec3 angle)
vec4 atan(vec4 y, vec4 x)
float atan(float y_over_x)
vec2 pow(vec2 x, vec2 y)
dvec3 sqrt(dvec3 x)
ivec4 abs(ivec4 x)
vec3 mod(vec3 x, float y)
vec2 modf(vec2 x, out vec2 i)
uvec3 min(uvec3 x, uint y)
ivec2 max(ivec2 x, ivec2 y)
vec4 clamp(vec4 x, float minVal, float maxVal)
uint clamp(uint x, uint minVal, uint maxVal)
vec3 mix(vec3 x, vec3 y, float a)
vec3 mix(vec3 x, vec3 y, bvec3 a)
ivec2 mix(ivec2 x, ivec2 y, bvec2 a)
vec4 step(float edge, vec4 x)
vec2 smoothstep(float edge0, float edge1, vec2 x)
bvec3 isnan(vec3 x)
ivec2 floatBitsToInt(vec2 value)
vec4 uintBitsToFloat(uvec4 value)
float fma(float a, float b, float c)
vec2 frexp(vec2 x, out ivec2 exp)
vec3 ldexp(vec3 x, ivec3 exp)
uint packUnorm2x16(vec2 v)
vec4 unpackSnorm4x8(uint p)
double packDouble2x32(uvec2 v)
float length(vec3 x)
float distance(vec2 p0, vec2 p1)
float dot(vec4 x, vec4 y)
vec3 cross(vec3 x, vec3 y)
vec3 refract(vec3 I, vec3 N, float eta)
mat3x2 matrixCompMult(mat3x2 x, mat3x2 y)
mat2x3 outerProduct(vec3 c, vec2 r)
mat4x3 transpose(mat3x4 m)
float determinant(mat3 m)
mat4 inverse(mat4 m)
bvec4 lessThan(uvec4 x, uvec4 y)
bvec2 equal(bvec2 x, bvec2 y)
bool any(bvec3 x)
bvec4 not(bvec4 x)
uvec2 uaddCarry(uvec2 x, uvec2 y, out uvec2 carry)
void umulExtended(uint x, uint y, out uint msb, out uint lsb)
ivec3 bitfieldExtract(ivec3 value, int offset, int bits)
uvec4 bitfieldInsert(uvec4 base, uvec4 insert, int offset, int bits)
ivec2 bitCount(uvec2 value)
int findMSB(int value)
vec4 texture(sampler1D sampler, float P)
vec4 texture(sampler2D sampler, vec2 P)
vec4 texture(sampler2D sampler, vec2 P, float bias)
ivec4 texture(isampler3D sampler, vec3 P)
uvec4 texture(usamplerCube sampler, vec3 P)
vec4 texture(sampler2DArray sampler, vec3 P)
vec4 texture(samplerCubeArray sampler, vec4 P)
float texture(sampler2DShadow sampler, vec3 P)
float texture(samplerCubeShadow sampler, vec4 P)
float texture(sampler2DArrayShadow sampler, vec4 P)
float texture(samplerCubeArrayShadow sampler, vec4 P, float compare)
vec4 textureProj(sampler2D sampler, vec3 P)
vec4 textureProj(sampler2D sampler, vec4 P)
vec4 textureProj(sampler1D sampler, vec2 P)
vec4 textureProj(sampler3D sampler, vec4 P)
float textureProj(sampler2DShadow sampler, vec4 P)
vec4 textureLod(sampler2D sampler, vec2 P, float lod)
vec4 textureLod(samplerCube sampler, vec3 P, float lod)
float textureLod(sampler2DShadow sampler, vec3 P, float lod)
vec4 textureOffset(sampler2D sampler, vec2 P, ivec2 offset)
vec4 textureOffset(sampler2DArray sampler, vec3 P, ivec2 offset)
vec4 texelFetch(sampler1D sampler, int P, int lod)
vec4 texelFetch(sampler2D sampler, ivec2 P, int lod)
vec4 texelFetch(sampler2DRect sampler, ivec2 P)
vec4 texelFetch(samplerBuffer sampler, int P)
ivec4 texelFetch(isampler2DMS sampler, ivec2 P, int sample)
vec4 texelFetch(sampler2DMSArray sampler, ivec3 P, int sample)
vec4 texelFetchOffset(sampler3D sampler, ivec3 P, int lod, ivec3 offset)
vec4 textureGrad(sampler2D sampler, vec2 P, vec2 dPdx, vec2 dPdy)
vec4 textureGrad(samplerCube sampler, vec3 P, vec3 dPdx, vec3 dPdy)
vec4 textureGather(sampler2D sampler, vec2 P)
vec4 textureGather(sampler2D sampler, vec2 P, int comp)
vec4 textureGather(sampler2DShadow sampler, vec2 P, float refZ)
vec4 textureGatherOffset(sampler2D sampler, vec2 P, ivec2 offset)
vec4 textureGatherOffsets(sampler2D sampler, vec2 P, ivec2 offsets[4])
int textureSize(sampler1D sampler, int lod)
ivec2 textureSize(sampler2D sampler, int lod)
ivec3 textureSize(sampler3D sampler, int lod)
ivec2 textureSize(samplerCube sampler, int lod)
ivec3 textureSize(sampler2DArray sampler, int lod)
ivec3 textureSize(samplerCubeArray sampler, int lod)
int textureSize(samplerBuffer sampler)
ivec2 textureSize(sampler2DMS sampler)
ivec2 textureSize(sampler2DShadow sampler, int lod)
vec2 textureQueryLod(sampler2D sampler, vec2 P)
int textureQueryLevels(usampler2D sampler)
int textureSamples(sampler2DMS sampler)
vec4 imageLoad(image2D image, ivec2 P)
void imageStore(uimage3D image, ivec3 P, uvec4 data)
ivec4 imageLoad(iimage2DMS image, ivec2 P, int sample)
ivec2 imageSize(image2D image)
ivec3 imageSize(image2DArray image)
ivec2 imageSize(imageCube image)
int imageAtomicAdd(iimage2D image, ivec2 P, int data)
uint imageAtomicCompSwap(uimage2D image, ivec2 P, uint compare, uint data)
float imageAtomicExchange(image2D image, ivec2 P, float data)
uint atomicCounterIncrement(atomic_uint c)
int atomicAdd(inout int mem, int data)
uint atomicCompSwap(inout uint mem, uint compare, uint data)
void EmitVertex()
void EmitStreamVertex(int stream)
float dFdx(float p)
vec2 fwidthFine(vec2 p)
vec3 interpolateAtSample(vec3 interpolant, int sample)
vec4 interpolateAtOffset(vec4 interpolant, vec2 offset)
void memoryBarrierShared()
void barrier()
bool subgroupAll(bool value)
vec4 subgroupAdd(vec4 value)
ivec2 subgroupInclusiveMin(ivec2 value)
uint subgroupClusteredAdd(uint value, uint clusterSize)
uvec4 subgroupBallot(bool value)
vec3 subgroupBroadcast(vec3 value, uint id)
bool reportIntersectionEXT(float hitT, uint hitKind)
void executeCallableEXT(uint sbtRecordIndex, int callable)
void rayQueryTerminateEXT(rayQueryEXT q)
mat4x3 rayQueryGetIntersectionObjectToWorldEXT(rayQueryEXT q, bool committed)
void SetMeshOutputsEXT(uint vertexCount, uint primitiveCount)
void EmitMeshTasksEXT(uint groupCountX, uint groupCountY, uint groupCountZ)
vec4 subpassLoad(subpassInput subpass)
vec4 texture2D(sampler2D sampler, vec2 coord)
vec4 texture2DProj(sampler2D sampler, vec3 coord)
vec4 textureCube(samplerCube sampler, vec3 coord)
vec4 shadow2D(sampler2DShadow sampler, vec3 coord)
vec4 ftransform()
vec2 degrees(vec2 radians)
vec3 exp2(vec3 x)
float inversesqrt(float x)
vec4 roundEven(vec4 x)
genTypePlaceholder
dvec2 fma(dvec2 a, dvec2 b, dvec2 c)
vec3 faceforward(vec3 N, vec3 I, vec3 Nref)
vec3 reflect(vec3 I, vec3 N)
void imulExtended(ivec2 x, ivec2 y, out ivec2 msb, out ivec2 lsb)
uvec3 bitfieldReverse(uvec3 value)
ivec4 findLSB(uvec4 value)
uvec2 usubBorrow(uvec2 x, uvec2 y, out uvec2 borrow)
uint packSnorm4x8(vec4 v)
vec2 unpackHalf2x16(uint v)
vec4 textureProjLod(sampler2D sampler, vec3 P, float lod)
vec4 textureProjGrad(sampler2D sampler, vec3 P, vec2 dPdx, vec2 dPdy)
vec4 textureLodOffset(sampler2D sampler, vec2 P, float lod, ivec2 offset)
float textureGrad(sampler2DShadow sampler, vec3 P, vec2 dPdx, vec2 dPdy)
float textureGrad(samplerCubeShadow sampler, vec4 P, vec3 dPdx, vec3 dPdy)
vec4 textureGather(samplerCube sampler, vec3 P)
ivec4 subpassLoad(isubpassInputMS subpass, int sample)
uint atomicCounterAdd(atomic_uint c, uint data)
int imageAtomicExchange(iimage1D image, int P, int data)
void memoryBarrierImage()
void groupMemoryBarrier()
bool allInvocationsEqual(bool value)
uint subgroupBallotFindMSB(uvec4 value)
vec2 subgroupQuadSwapDiagonal(vec2 value)
void rayQueryConfirmIntersectionEXT(rayQueryEXT q)
void traceRayEXT(accelerationStructureEXT topLevel, uint rayFlags, uint cullMask, uint sbtRecordOffset, uint sbtRecordStride, uint missIndex, vec3 origin, float Tmin, vec3 direction, float Tmax, int payload)
uvec2 clockRealtime2x32EXT()`.split('\n').filter((line) => line !== 'genTypePlaceholder');

describe('function catalog', () => {
  const signatures = new Set(all.map(signatureText));

  it.each(REQUIRED)('has %s', (name) => {
    expect(builtinFunctions().has(name)).toBe(true);
  });

  it.each(SIGNATURES)('%s', (signature) => {
    expect(signatures.has(signature), signature).toBe(true);
  });

  it('expands to thousands of typed overloads without duplicates', () => {
    expect(builtinFunctions().size).toBeGreaterThan(280);
    expect(all.length).toBeGreaterThan(1900);
    const keys = all.map((o) => `${o.name}(${o.params.map((p) => p.typeName).join()})`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('documents every overload and keeps version ranges sane', () => {
    for (const overload of all) {
      const label = signatureText(overload);
      expect(overload.doc.length, label).toBeGreaterThan(10);
      expect(overload.url, label).toMatch(/^https:\/\/(registry\.khronos\.org|github\.com\/KhronosGroup)\//);
      expect(overload.returnType.kind, label).not.toBe('error');
      expect(overload.params.every((p) => p.type.kind !== 'error'), label).toBe(true);
      const a = parseAvailability(overload.availability);
      expect(a.gl === null || a.until === null || a.gl <= a.until, label).toBe(true);
      expect(a.es === null || a.esUntil === null || a.es <= a.esUntil, label).toBe(true);
    }
  });
});

describe('variable, layout, extension, snippet and diagnostic tables', () => {
  it.each(
    `gl_Position gl_PointSize gl_ClipDistance gl_VertexID gl_VertexIndex gl_InstanceID gl_InstanceIndex gl_FragCoord gl_FrontFacing gl_PointCoord gl_FragDepth gl_SampleMask gl_Layer gl_ViewportIndex gl_PrimitiveID gl_InvocationID gl_in gl_out gl_TessLevelOuter gl_TessCoord gl_NumWorkGroups gl_WorkGroupSize gl_WorkGroupID gl_LocalInvocationID gl_GlobalInvocationID gl_LocalInvocationIndex gl_SubgroupSize gl_LaunchIDEXT gl_LaunchSizeEXT gl_WorldRayOriginEXT gl_HitTEXT gl_InstanceCustomIndexEXT gl_MeshVerticesEXT gl_PrimitiveTriangleIndicesEXT gl_MeshPrimitivesEXT gl_HelperInvocation gl_BaryCoordEXT gl_ViewIndex gl_FragColor gl_FragData gl_Vertex gl_Normal gl_ModelViewMatrix gl_TexCoord gl_MaxDrawBuffers gl_MaxTextureImageUnits gl_MaxVertexAttribs gl_MaxComputeAtomicCounters`.split(' '),
  )('has the variable %s', (name) => {
    const variants = builtinVariables().get(name)!;
    expect(variants.length).toBeGreaterThan(0);
    for (const variable of variants) {
      expect(variable.doc.length).toBeGreaterThan(10);
      expect(variable.type.kind).not.toBe('error');
      expect(variable.url).toMatch(/^https:/);
      expect(() => parseAvailability(variable.availability)).not.toThrow();
    }
  });

  it('has valid layout entries', () => {
    for (const entry of layoutEntries().values()) {
      expect(() => parseAvailability(entry.availability), entry.name).not.toThrow();
      expect(entry.targets.length, entry.name).toBeGreaterThan(0);
    }
    expect(layoutEntries().size).toBeGreaterThan(90);
  });

  it('derives what each extension enables', () => {
    expect(extensionDatabase().get('GL_EXT_ray_query')!.functions).toContain('rayQueryProceedEXT');
    expect(extensionDatabase().get('GL_KHR_shader_subgroup_vote')!.functions).toContain('subgroupAll');
    expect(extensionDatabase().get('GL_EXT_scalar_block_layout')!.layouts).toContain('scalar');
    expect(extensionDatabase().size).toBeGreaterThan(150);
  });

  it.each(allSnippets().filter((s) => s.stages).map((s) => [s.label, s] as const))('the %s compiles cleanly', (_name, snippet) => {
    const a = parseAvailability(snippet.availability);
    const vulkan = a.vulkan === 'only' || a.gl === null;
    const extension = a.gl === null && a.extensions[0] ? `#extension ${a.extensions[0]} : require\n` : '';
    const version = snippet.availability.includes('until=') ? '120' : vulkan ? '460' : '460 core';
    let body = snippet.body;
    while (/\$\{\d+[:|]/.test(body)) {
      body = body.replace(/\$\{\d+:([^{}]*)\}/g, '$1').replace(/\$\{\d+\|([^,|}]*)[^}]*\}/g, '$1');
    }
    body = body.replace(/\$\d/g, '');
    const stage = snippet.stages![0];
    const { model } = build(extension + body, { stage, version, api: vulkan ? 'vulkan' : undefined });
    expect(problems(model)).toEqual([]);
  });

  it('describes every code the front-end can emit', () => {
    for (const code of Object.values(Codes)) {
      expect(diagnosticCatalog().has(code), code).toBe(true);
    }
  });

  it('explains codes with examples', () => {
    expect(explain('GLSL3001')).toContain('Wrong:');
    expect(explain('GLSL9999')).toBeNull();
  });

  it.each([
    ['130', 'version', { api: 'opengl', version: 120 }],
    ['130 es300', 'ok', { api: 'opengles', version: 310 }],
    ['400 ext=GL_A', 'extension', { api: 'opengl', version: 330 }],
    ['110 until=140', 'removed', { api: 'opengl', version: 330 }],
    ['110 stage=frag', 'stage', { api: 'opengl', version: 330, stage: 'vertex' }],
    ['140 vk=only', 'api', { api: 'opengl', version: 450 }],
  ] as const)('availability %s → %s', (spec, status, target) => {
    expect(availabilityStatus(spec, { profile: 'core', stage: 'fragment', extensions: new Map(), ...target })).toBe(status);
  });
});
