import type * as Monaco from 'monaco-editor';

export type ShaderStage = 'vertex' | 'fragment' | 'geometry' | 'tess-control' | 'tess-evaluation' | 'compute' | 'generic';

export interface BuiltinDoc {
  signature: string;
  description: string;
  since?: string;
}

export const GLSL_KEYWORDS = `attribute const uniform varying buffer shared coherent volatile restrict readonly writeonly
precision lowp mediump highp invariant centroid flat smooth noperspective patch sample
break continue do for while switch case default if else discard return struct
void bool int uint float double true false layout in out inout
subroutine precise
`.trim().split(/\s+/);

export const GLSL_TYPES = `void bool bvec2 bvec3 bvec4 int ivec2 ivec3 ivec4 uint uvec2 uvec3 uvec4
float vec2 vec3 vec4 double dvec2 dvec3 dvec4
mat2 mat3 mat4 mat2x2 mat2x3 mat2x4 mat3x2 mat3x3 mat3x4 mat4x2 mat4x3 mat4x4
dmat2 dmat3 dmat4 dmat2x2 dmat2x3 dmat2x4 dmat3x2 dmat3x3 dmat3x4 dmat4x2 dmat4x3 dmat4x4
atomic_uint
sampler1D sampler2D sampler3D samplerCube sampler2DRect sampler1DArray sampler2DArray samplerCubeArray
samplerBuffer sampler2DMS sampler2DMSArray sampler1DShadow sampler2DShadow samplerCubeShadow
sampler1DArrayShadow sampler2DArrayShadow samplerCubeArrayShadow
isampler1D isampler2D isampler3D isamplerCube isampler2DRect isampler1DArray isampler2DArray
isamplerBuffer isampler2DMS isampler2DMSArray
usampler1D usampler2D usampler3D usamplerCube usampler2DRect usampler1DArray usampler2DArray
usamplerBuffer usampler2DMS usampler2DMSArray
image1D image2D image3D imageCube image2DRect image1DArray image2DArray imageCubeArray imageBuffer image2DMS image2DMSArray
iimage1D iimage2D iimage3D iimageCube uimage1D uimage2D uimage3D uimageCube
`.trim().split(/\s+/);

const unary = (name: string, desc: string) => ({ signature: 'genType ' + name + '(genType x)', description: desc });
const binary = (name: string, desc: string) => ({ signature: 'genType ' + name + '(genType x, genType y)', description: desc });

export const GLSL_BUILTINS: Record<string, BuiltinDoc> = {
  radians: unary('radians', 'Converts degrees to radians.'), degrees: unary('degrees', 'Converts radians to degrees.'),
  sin: unary('sin', 'Returns the sine of an angle in radians.'), cos: unary('cos', 'Returns the cosine of an angle in radians.'),
  tan: unary('tan', 'Returns the tangent of an angle in radians.'), asin: unary('asin', 'Arc sine; result is in radians.'),
  acos: unary('acos', 'Arc cosine; result is in radians.'), atan: { signature: 'genType atan(genType y, genType x)', description: 'Four-quadrant arc tangent.' },
  pow: { signature: 'genType pow(genType x, genType y)', description: 'Returns x raised to the power y.' },
  exp: unary('exp', 'Returns e raised to x.'), log: unary('log', 'Natural logarithm.'), exp2: unary('exp2', 'Returns 2 raised to x.'), log2: unary('log2', 'Base-2 logarithm.'),
  sqrt: unary('sqrt', 'Square root.'), inversesqrt: unary('inversesqrt', 'Fast inverse square root.'), abs: unary('abs', 'Absolute value.'), sign: unary('sign', 'Returns -1, 0 or 1 according to the sign of x.'),
  floor: unary('floor', 'Largest integer value not greater than x.'), trunc: unary('trunc', 'Rounds toward zero.'), round: unary('round', 'Rounds to the nearest integer.'), ceil: unary('ceil', 'Smallest integer value not less than x.'),
  fract: unary('fract', 'Returns the fractional part of x.'), mod: binary('mod', 'Modulo operation: x - y * floor(x / y).'),
  min: binary('min', 'Component-wise minimum.'), max: binary('max', 'Component-wise maximum.'), clamp: { signature: 'genType clamp(genType x, genType minVal, genType maxVal)', description: 'Constrains x to the inclusive range [minVal, maxVal].' },
  mix: { signature: 'genType mix(genType x, genType y, genType a)', description: 'Linear interpolation between x and y.' },
  step: { signature: 'genType step(genType edge, genType x)', description: 'Returns 0.0 below edge and 1.0 otherwise.' },
  smoothstep: { signature: 'genType smoothstep(genType edge0, genType edge1, genType x)', description: 'Smooth Hermite interpolation between edge0 and edge1.' },
  length: unary('length', 'Returns the vector length.'), distance: { signature: 'float distance(genType p0, genType p1)', description: 'Distance between two points.' },
  dot: { signature: 'float dot(genType x, genType y)', description: 'Dot product.' }, cross: { signature: 'vec3 cross(vec3 x, vec3 y)', description: 'Cross product of two 3D vectors.' },
  normalize: unary('normalize', 'Returns a vector with length 1.'), faceforward: { signature: 'genType faceforward(genType N, genType I, genType Nref)', description: 'Orients a normal to face away from the incident vector.' },
  reflect: { signature: 'genType reflect(genType I, genType N)', description: 'Reflection direction for an incident vector and normal.' },
  refract: { signature: 'genType refract(genType I, genType N, float eta)', description: 'Refraction direction using the relative index of refraction.' },
  matrixCompMult: { signature: 'mat matrixCompMult(mat x, mat y)', description: 'Component-wise matrix multiplication (not a matrix product).' },
  transpose: { signature: 'mat transpose(mat m)', description: 'Returns the transpose of a matrix.' }, determinant: { signature: 'float determinant(mat m)', description: 'Returns the determinant of a square matrix.' },
  inverse: { signature: 'mat inverse(mat m)', description: 'Returns the inverse of a square matrix.' },
  texture: { signature: 'gvec4 texture(gsampler sampler, vecN P [, float bias])', description: 'Samples a texture using normalized coordinates.' },
  textureLod: { signature: 'gvec4 textureLod(gsampler sampler, vecN P, float lod)', description: 'Samples a texture at an explicit level of detail.' },
  textureGrad: { signature: 'gvec4 textureGrad(gsampler sampler, vecN P, vecN dPdx, vecN dPdy)', description: 'Samples a texture using explicit coordinate gradients.' },
  textureSize: { signature: 'ivecN textureSize(gsampler sampler, int lod)', description: 'Returns the dimensions of a texture level.' },
  texelFetch: { signature: 'gvec4 texelFetch(gsampler sampler, ivecN P, int lod)', description: 'Fetches a single texel using integer coordinates.' },
  dFdx: unary('dFdx', 'Partial derivative with respect to screen-space x; fragment stage.'), dFdy: unary('dFdy', 'Partial derivative with respect to screen-space y; fragment stage.'),
  fwidth: unary('fwidth', 'Sum of absolute screen-space derivatives; fragment stage.'), any: { signature: 'bool any(bvec x)', description: 'Returns true if any component is true.' },
  all: { signature: 'bool all(bvec x)', description: 'Returns true if all components are true.' }, not: { signature: 'bvec not(bvec x)', description: 'Logical complement of each component.' },
  isnan: { signature: 'genBType isnan(genType x)', description: 'Tests each component for NaN.' }, isinf: { signature: 'genBType isinf(genType x)', description: 'Tests each component for infinity.' },
  bitfieldExtract: { signature: 'genIType bitfieldExtract(genIType value, int offset, int bits)', description: 'Extracts a range of bits.' },
  bitfieldInsert: { signature: 'genIType bitfieldInsert(genIType base, genIType insert, int offset, int bits)', description: 'Inserts a bitfield.' },
  bitfieldReverse: unary('bitfieldReverse', 'Reverses the order of bits.'), bitCount: unary('bitCount', 'Counts the number of set bits.'),
  findLSB: unary('findLSB', 'Finds the least significant set bit.'), findMSB: unary('findMSB', 'Finds the most significant set bit.'),
  barrier: { signature: 'void barrier()', description: 'Synchronizes invocations within a work group; compute/tessellation control contexts.' },
  memoryBarrier: { signature: 'void memoryBarrier()', description: 'Orders memory transactions issued by a shader invocation.' },
  memoryBarrierImage: { signature: 'void memoryBarrierImage()', description: 'Orders image memory accesses.' },
  atomicAdd: { signature: 'uint atomicAdd(inout uint mem, uint data)', description: 'Atomically adds data and returns the original value.' },
  EmitVertex: { signature: 'void EmitVertex()', description: 'Emits the current vertex from a geometry shader.' },
  EndPrimitive: { signature: 'void EndPrimitive()', description: 'Ends the current geometry output primitive.' },
  imageLoad: { signature: 'gvec4 imageLoad(gimage image, ivecN P)', description: 'Loads a texel from an image.' },
  imageStore: { signature: 'void imageStore(gimage image, ivecN P, gvec4 data)', description: 'Stores a texel into an image.' },
};

export const GLSL_CONSTANTS = ['gl_MaxVertexAttribs','gl_MaxVertexUniformVectors','gl_MaxVaryingVectors','gl_MaxVertexTextureImageUnits','gl_MaxCombinedTextureImageUnits','gl_MaxTextureImageUnits','gl_MaxFragmentUniformVectors','gl_MaxDrawBuffers','gl_MaxVertexOutputComponents','gl_MaxFragmentInputComponents','gl_MaxComputeWorkGroupCount','gl_MaxComputeWorkGroupSize'];

export const STAGE_BUILTINS: Record<ShaderStage, string[]> = {
  vertex: ['gl_Position','gl_PointSize','gl_VertexID','gl_InstanceID','gl_ClipDistance','gl_CullDistance'],
  fragment: ['gl_FragCoord','gl_FrontFacing','gl_FragDepth','gl_PointCoord','gl_SampleID','gl_SamplePosition','gl_SampleMaskIn','gl_SampleMask'],
  geometry: ['gl_Position','gl_PointSize','gl_InvocationID','gl_PrimitiveIDIn','gl_PrimitiveID','gl_Layer','gl_ViewportIndex','gl_ClipDistance','gl_CullDistance'],
  'tess-control': ['gl_Position','gl_InvocationID','gl_PatchVerticesIn','gl_PrimitiveID','gl_TessLevelOuter','gl_TessLevelInner'],
  'tess-evaluation': ['gl_Position','gl_PatchVerticesIn','gl_PrimitiveID','gl_TessCoord','gl_TessLevelOuter','gl_TessLevelInner'],
  compute: ['gl_NumWorkGroups','gl_WorkGroupSize','gl_WorkGroupID','gl_LocalInvocationID','gl_GlobalInvocationID','gl_LocalInvocationIndex'],
  generic: ['gl_Position','gl_PointSize','gl_VertexID','gl_InstanceID','gl_FragCoord','gl_FrontFacing','gl_FragDepth','gl_PointCoord','gl_GlobalInvocationID','gl_LocalInvocationID','gl_WorkGroupID','gl_NumWorkGroups'],
};

export const GLSL_DIRECTIVES = ['version','extension','define','undef','if','ifdef','ifndef','elif','else','endif','error','pragma','line'];

export const GLSL_VERSIONS = ['100','110','120','130','140','150','150 core','150 compatibility','300 es','310 es','320 es','330','330 core','330 compatibility','400','400 core','400 compatibility','410','410 core','410 compatibility','420','420 core','420 compatibility','430','430 core','430 compatibility','440','440 core','440 compatibility','450','450 core','450 compatibility','460','460 core','460 compatibility'];

export interface ShaderSnippet { label: string; detail: string; body: string; stage?: ShaderStage; }
export const GLSL_SNIPPETS: ShaderSnippet[] = [
  { label: 'main', detail: 'Main shader entry point', body: 'void main() {\n\t$0\n}' },
  { label: 'uniform', detail: 'Uniform declaration', body: 'uniform ${1:float} ${2:u_value};$0' },
  { label: 'in', detail: 'Stage input', body: 'in ${1:vec3} ${2:v_value};$0' },
  { label: 'out', detail: 'Stage output', body: 'out ${1:vec4} ${2:fragColor};$0' },
  { label: 'for', detail: 'Indexed for loop', body: 'for (int ${1:i} = 0; ${1:i} < ${2:count}; ++${1:i}) {\n\t$0\n}' },
  { label: 'if', detail: 'Conditional block', body: 'if (${1:condition}) {\n\t$0\n}' },
  { label: 'texture', detail: 'Texture sampling', body: 'texture(${1:u_texture}, ${2:v_uv})$0' },
  { label: 'frag-output', detail: 'Fragment output boilerplate', body: '#version 330 core\n\nout vec4 fragColor;\n\nvoid main() {\n\tfragColor = vec4(1.0);\n}' , stage: 'fragment' },
  { label: 'vertex-basic', detail: 'Basic vertex shader', body: '#version 330 core\n\nlayout(location = 0) in vec3 a_position;\nlayout(location = 1) in vec2 a_uv;\nout vec2 v_uv;\nuniform mat4 u_mvp;\n\nvoid main() {\n\tv_uv = a_uv;\n\tgl_Position = u_mvp * vec4(a_position, 1.0);\n}', stage: 'vertex' },
  { label: 'fragment-texture', detail: 'Textured fragment shader', body: '#version 330 core\nin vec2 v_uv;\nout vec4 fragColor;\nuniform sampler2D u_texture;\n\nvoid main() {\n\tfragColor = texture(u_texture, v_uv);\n}', stage: 'fragment' },
  { label: 'compute-basic', detail: 'Compute shader with 8×8 work groups', body: '#version 430 core\nlayout(local_size_x = 8, local_size_y = 8) in;\n\nvoid main() {\n\tivec2 pixel = ivec2(gl_GlobalInvocationID.xy);\n\t$0\n}', stage: 'compute' },
  { label: 'normal-lighting', detail: 'Diffuse lighting (Lambert)', body: 'vec3 N = normalize(${1:normal});\nvec3 L = normalize(${2:lightDirection});\nfloat diffuse = max(dot(N, L), 0.0);\n$0' },
];

export function shaderStageFromPath(path: string): ShaderStage {
  const ext = path.toLowerCase().split('.').pop() ?? '';
  if (ext === 'vert') return 'vertex';
  if (ext === 'frag') return 'fragment';
  if (ext === 'geo' || ext === 'geom') return 'geometry';
  if (ext === 'tesc') return 'tess-control';
  if (ext === 'tese') return 'tess-evaluation';
  if (ext === 'comp' || ext === 'com') return 'compute';
  return 'generic';
}
