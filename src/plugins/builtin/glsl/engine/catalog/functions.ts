// Built-in functions that are described by generic templates. Texture and image families are generated in
// textures.ts from the sampler shapes.
//
// Format of a group header:  `# family | availability | reference page`
// Format of a row:           `return name(params) | description [| availability override]`
// Generic names: genType genDType genIType genUType genBType genF16Type (1-4 components, same size in a row),
// vec dvec ivec uvec bvec (2-4 components), mat dmat (all nine shapes), gnum (int/uint pairs for atomics).

export interface FunctionRow {
  family: string;
  availability: string;
  page: string;
  signature: string;
  doc: string;
}

const TABLE = `
# angle | 110 es100 | gl4
genType radians(genType degrees) | Converts an angle from degrees to radians.
genType degrees(genType radians) | Converts an angle from radians to degrees.
genType sin(genType angle) | Sine of an angle given in radians.
genType cos(genType angle) | Cosine of an angle given in radians.
genType tan(genType angle) | Tangent of an angle given in radians.
genType asin(genType x) | Angle in [-π/2, π/2] whose sine is x; undefined outside [-1, 1].
genType acos(genType x) | Angle in [0, π] whose cosine is x; undefined outside [-1, 1].
genType atan(genType y, genType x) | Angle of the point (x, y), using the signs of both to pick the quadrant.
genType atan(genType y_over_x) | Angle in [-π/2, π/2] whose tangent is the argument.
genType sinh(genType x) | Hyperbolic sine. | 130 es300
genType cosh(genType x) | Hyperbolic cosine. | 130 es300
genType tanh(genType x) | Hyperbolic tangent. | 130 es300
genType asinh(genType x) | Inverse hyperbolic sine. | 130 es300
genType acosh(genType x) | Inverse hyperbolic cosine; undefined for x < 1. | 130 es300
genType atanh(genType x) | Inverse hyperbolic tangent; undefined for |x| >= 1. | 130 es300
# exponential | 110 es100 | gl4
genType pow(genType x, genType y) | x raised to the power y; undefined for negative x.
genType exp(genType x) | Natural exponential of x.
genType log(genType x) | Natural logarithm of x; undefined for x <= 0.
genType exp2(genType x) | Two raised to the power x.
genType log2(genType x) | Base-2 logarithm of x.
genType sqrt(genType x) | Square root of x; undefined for negative x.
genDType sqrt(genDType x) | Double precision square root. | 400 ext=GL_ARB_gpu_shader_fp64
genType inversesqrt(genType x) | One divided by the square root of x.
genDType inversesqrt(genDType x) | Double precision reciprocal square root. | 400 ext=GL_ARB_gpu_shader_fp64
# common | 110 es100 | gl4
genType abs(genType x) | Absolute value of each component.
genIType abs(genIType x) | Absolute value of each integer component. | 130 es300
genType sign(genType x) | Returns -1, 0 or 1 according to the sign of x.
genIType sign(genIType x) | Sign of each integer component. | 130 es300
genType floor(genType x) | Largest whole number not greater than x.
genType trunc(genType x) | Removes the fractional part, rounding toward zero. | 130 es300
genType round(genType x) | Nearest whole number; ties go in an implementation chosen direction. | 130 es300
genType roundEven(genType x) | Nearest whole number; ties go to the even one. | 130 es300
genType ceil(genType x) | Smallest whole number not less than x.
genType fract(genType x) | Fractional part, x - floor(x).
genType mod(genType x, float y) | Floating point modulus x - y * floor(x / y).
genType mod(genType x, genType y) | Component-wise floating point modulus.
genType modf(genType x, out genType i) | Splits x into whole (stored in i) and fractional parts. | 130 es300
genType min(genType x, genType y) | Smaller of the two values.
genType min(genType x, float y) | Smaller of each component and y.
genIType min(genIType x, genIType y) | Smaller of two integers. | 130 es300
genIType min(genIType x, int y) | Smaller of each component and y. | 130 es300
genUType min(genUType x, genUType y) | Smaller of two unsigned integers. | 130 es300
genUType min(genUType x, uint y) | Smaller of each component and y. | 130 es300
genType max(genType x, genType y) | Larger of the two values.
genType max(genType x, float y) | Larger of each component and y.
genIType max(genIType x, genIType y) | Larger of two integers. | 130 es300
genIType max(genIType x, int y) | Larger of each component and y. | 130 es300
genUType max(genUType x, genUType y) | Larger of two unsigned integers. | 130 es300
genUType max(genUType x, uint y) | Larger of each component and y. | 130 es300
genType clamp(genType x, genType minVal, genType maxVal) | Restricts x to the range [minVal, maxVal].
genType clamp(genType x, float minVal, float maxVal) | Restricts every component to the same range.
genIType clamp(genIType x, genIType minVal, genIType maxVal) | Integer range restriction. | 130 es300
genIType clamp(genIType x, int minVal, int maxVal) | Integer range restriction with scalar bounds. | 130 es300
genUType clamp(genUType x, genUType minVal, genUType maxVal) | Unsigned range restriction. | 130 es300
genUType clamp(genUType x, uint minVal, uint maxVal) | Unsigned range restriction with scalar bounds. | 130 es300
genType mix(genType x, genType y, genType a) | Linear blend x * (1 - a) + y * a.
genType mix(genType x, genType y, float a) | Linear blend with one weight for all components.
genType mix(genType x, genType y, genBType a) | Picks y where a is true and x elsewhere, without blending. | 130 es300
genIType mix(genIType x, genIType y, genBType a) | Component selection for integers. | 450 es310 ext=GL_EXT_shader_integer_mix
genUType mix(genUType x, genUType y, genBType a) | Component selection for unsigned integers. | 450 es310 ext=GL_EXT_shader_integer_mix
genBType mix(genBType x, genBType y, genBType a) | Component selection for booleans. | 450 es310 ext=GL_EXT_shader_integer_mix
genType step(genType edge, genType x) | 0 where x < edge, otherwise 1.
genType step(float edge, genType x) | Step against one edge for all components.
genType smoothstep(genType edge0, genType edge1, genType x) | Smooth Hermite transition from 0 to 1 between the two edges.
genType smoothstep(float edge0, float edge1, genType x) | Smooth transition with scalar edges.
genDType abs(genDType x) | Double precision absolute value. | 400 ext=GL_ARB_gpu_shader_fp64
genDType floor(genDType x) | Double precision floor. | 400 ext=GL_ARB_gpu_shader_fp64
genDType fract(genDType x) | Double precision fractional part. | 400 ext=GL_ARB_gpu_shader_fp64
genDType min(genDType x, genDType y) | Double precision minimum. | 400 ext=GL_ARB_gpu_shader_fp64
genDType max(genDType x, genDType y) | Double precision maximum. | 400 ext=GL_ARB_gpu_shader_fp64
genDType clamp(genDType x, genDType minVal, genDType maxVal) | Double precision clamp. | 400 ext=GL_ARB_gpu_shader_fp64
genDType mix(genDType x, genDType y, genDType a) | Double precision linear blend. | 400 ext=GL_ARB_gpu_shader_fp64
genDType mix(genDType x, genDType y, double a) | Double precision blend with scalar weight. | 400 ext=GL_ARB_gpu_shader_fp64
genBType isnan(genType x) | True where the value is not-a-number. | 130 es300
genBType isnan(genDType x) | True where a double is not-a-number. | 400 ext=GL_ARB_gpu_shader_fp64
genBType isinf(genType x) | True where the value is positive or negative infinity. | 130 es300
genBType isinf(genDType x) | True where a double is infinite. | 400 ext=GL_ARB_gpu_shader_fp64
genIType floatBitsToInt(genType value) | Reinterprets the bits of a float as a signed integer. | 330 es300 ext=GL_ARB_shader_bit_encoding,GL_ARB_gpu_shader5
genUType floatBitsToUint(genType value) | Reinterprets the bits of a float as an unsigned integer. | 330 es300 ext=GL_ARB_shader_bit_encoding,GL_ARB_gpu_shader5
genType intBitsToFloat(genIType value) | Reinterprets integer bits as a float. | 330 es300 ext=GL_ARB_shader_bit_encoding,GL_ARB_gpu_shader5
genType uintBitsToFloat(genUType value) | Reinterprets unsigned integer bits as a float. | 330 es300 ext=GL_ARB_shader_bit_encoding,GL_ARB_gpu_shader5
genType fma(genType a, genType b, genType c) | a * b + c computed as one operation when marked precise. | 400 es320 ext=GL_ARB_gpu_shader5,GL_EXT_gpu_shader5
genDType fma(genDType a, genDType b, genDType c) | Double precision fused multiply-add. | 400 ext=GL_ARB_gpu_shader5,GL_ARB_gpu_shader_fp64
genType frexp(genType x, out genIType exp) | Splits x into a significand in [0.5, 1) and a power-of-two exponent. | 400 es310 ext=GL_ARB_gpu_shader5
genType ldexp(genType x, genIType exp) | Builds x * 2^exp. | 400 es310 ext=GL_ARB_gpu_shader5
# packing | 420 es300 ext=GL_ARB_shading_language_packing | gl4
uint packUnorm2x16(vec2 v) | Packs two [0, 1] floats into two 16-bit unsigned integers.
uint packSnorm2x16(vec2 v) | Packs two [-1, 1] floats into two 16-bit signed integers.
uint packUnorm4x8(vec4 v) | Packs four [0, 1] floats into four bytes. | 420 es310 ext=GL_ARB_shading_language_packing
uint packSnorm4x8(vec4 v) | Packs four [-1, 1] floats into four signed bytes. | 420 es310 ext=GL_ARB_shading_language_packing
vec2 unpackUnorm2x16(uint p) | Expands two 16-bit unsigned integers to [0, 1] floats.
vec2 unpackSnorm2x16(uint p) | Expands two 16-bit signed integers to [-1, 1] floats.
vec4 unpackUnorm4x8(uint p) | Expands four bytes to [0, 1] floats. | 420 es310 ext=GL_ARB_shading_language_packing
vec4 unpackSnorm4x8(uint p) | Expands four signed bytes to [-1, 1] floats. | 420 es310 ext=GL_ARB_shading_language_packing
uint packHalf2x16(vec2 v) | Packs two floats as 16-bit half floats into one uint.
vec2 unpackHalf2x16(uint v) | Expands two half floats packed in a uint.
double packDouble2x32(uvec2 v) | Builds a double from two 32-bit words, low word first. | 400 ext=GL_ARB_gpu_shader_fp64
uvec2 unpackDouble2x32(double v) | Splits a double into two 32-bit words. | 400 ext=GL_ARB_gpu_shader_fp64
# geometric | 110 es100 | gl4
float length(genType x) | Euclidean length of a vector.
double length(genDType x) | Double precision vector length. | 400 ext=GL_ARB_gpu_shader_fp64
float distance(genType p0, genType p1) | Distance between two points.
double distance(genDType p0, genDType p1) | Double precision distance. | 400 ext=GL_ARB_gpu_shader_fp64
float dot(genType x, genType y) | Dot product of two vectors.
double dot(genDType x, genDType y) | Double precision dot product. | 400 ext=GL_ARB_gpu_shader_fp64
vec3 cross(vec3 x, vec3 y) | Cross product, perpendicular to both inputs.
dvec3 cross(dvec3 x, dvec3 y) | Double precision cross product. | 400 ext=GL_ARB_gpu_shader_fp64
genType normalize(genType v) | Vector with the same direction and length 1.
genDType normalize(genDType v) | Double precision normalisation. | 400 ext=GL_ARB_gpu_shader_fp64
genType faceforward(genType N, genType I, genType Nref) | Returns N flipped so that it faces against the incident vector.
genType reflect(genType I, genType N) | Mirrors the incident vector about a normalised normal.
genType refract(genType I, genType N, float eta) | Refraction direction for the given ratio of indices; zero on total internal reflection.
vec4 ftransform() | Fixed-function compatible vertex transform. | 110 stage=vert until=140 dep=130
# matrix | 110 es100 | gl4
mat matrixCompMult(mat x, mat y) | Component-wise product (the * operator is the linear algebra product).
dmat matrixCompMult(dmat x, dmat y) | Component-wise product of double matrices. | 400 ext=GL_ARB_gpu_shader_fp64
mat2 outerProduct(vec2 c, vec2 r) | Column vector times row vector. | 120 es300
mat3 outerProduct(vec3 c, vec3 r) | Column vector times row vector. | 120 es300
mat4 outerProduct(vec4 c, vec4 r) | Column vector times row vector. | 120 es300
mat2x3 outerProduct(vec3 c, vec2 r) | Outer product producing 2 columns of 3. | 120 es300
mat3x2 outerProduct(vec2 c, vec3 r) | Outer product producing 3 columns of 2. | 120 es300
mat2x4 outerProduct(vec4 c, vec2 r) | Outer product producing 2 columns of 4. | 120 es300
mat4x2 outerProduct(vec2 c, vec4 r) | Outer product producing 4 columns of 2. | 120 es300
mat3x4 outerProduct(vec4 c, vec3 r) | Outer product producing 3 columns of 4. | 120 es300
mat4x3 outerProduct(vec3 c, vec4 r) | Outer product producing 4 columns of 3. | 120 es300
mat2 transpose(mat2 m) | Swaps rows and columns. | 120 es300
mat3 transpose(mat3 m) | Swaps rows and columns. | 120 es300
mat4 transpose(mat4 m) | Swaps rows and columns. | 120 es300
mat2x3 transpose(mat3x2 m) | Swaps rows and columns. | 120 es300
mat3x2 transpose(mat2x3 m) | Swaps rows and columns. | 120 es300
mat2x4 transpose(mat4x2 m) | Swaps rows and columns. | 120 es300
mat4x2 transpose(mat2x4 m) | Swaps rows and columns. | 120 es300
mat3x4 transpose(mat4x3 m) | Swaps rows and columns. | 120 es300
mat4x3 transpose(mat3x4 m) | Swaps rows and columns. | 120 es300
float determinant(mat2 m) | Determinant of a square matrix. | 150 es300
float determinant(mat3 m) | Determinant of a square matrix. | 150 es300
float determinant(mat4 m) | Determinant of a square matrix. | 150 es300
mat2 inverse(mat2 m) | Inverse matrix; undefined for singular input. | 140 es300
mat3 inverse(mat3 m) | Inverse matrix; undefined for singular input. | 140 es300
mat4 inverse(mat4 m) | Inverse matrix; undefined for singular input. | 140 es300
# relational | 110 es100 | gl4
bvec lessThan(vec x, vec y) | Component-wise x < y.
bvec lessThan(ivec x, ivec y) | Component-wise x < y.
bvec lessThan(uvec x, uvec y) | Component-wise x < y. | 130 es300
bvec lessThanEqual(vec x, vec y) | Component-wise x <= y.
bvec lessThanEqual(ivec x, ivec y) | Component-wise x <= y.
bvec lessThanEqual(uvec x, uvec y) | Component-wise x <= y. | 130 es300
bvec greaterThan(vec x, vec y) | Component-wise x > y.
bvec greaterThan(ivec x, ivec y) | Component-wise x > y.
bvec greaterThan(uvec x, uvec y) | Component-wise x > y. | 130 es300
bvec greaterThanEqual(vec x, vec y) | Component-wise x >= y.
bvec greaterThanEqual(ivec x, ivec y) | Component-wise x >= y.
bvec greaterThanEqual(uvec x, uvec y) | Component-wise x >= y. | 130 es300
bvec equal(vec x, vec y) | Component-wise equality.
bvec equal(ivec x, ivec y) | Component-wise equality.
bvec equal(uvec x, uvec y) | Component-wise equality. | 130 es300
bvec equal(bvec x, bvec y) | Component-wise equality.
bvec notEqual(vec x, vec y) | Component-wise inequality.
bvec notEqual(ivec x, ivec y) | Component-wise inequality.
bvec notEqual(uvec x, uvec y) | Component-wise inequality. | 130 es300
bvec notEqual(bvec x, bvec y) | Component-wise inequality.
bool any(bvec x) | True if at least one component is true.
bool all(bvec x) | True only if every component is true.
bvec not(bvec x) | Component-wise logical negation.
# integer | 400 es310 ext=GL_ARB_gpu_shader5 | gl4
genUType uaddCarry(genUType x, genUType y, out genUType carry) | Adds with a carry out.
genUType usubBorrow(genUType x, genUType y, out genUType borrow) | Subtracts with a borrow out.
void umulExtended(genUType x, genUType y, out genUType msb, out genUType lsb) | Full 64-bit unsigned product as two halves.
void imulExtended(genIType x, genIType y, out genIType msb, out genIType lsb) | Full 64-bit signed product as two halves.
genIType bitfieldExtract(genIType value, int offset, int bits) | Extracts a sign-extended bit range.
genUType bitfieldExtract(genUType value, int offset, int bits) | Extracts a zero-extended bit range.
genIType bitfieldInsert(genIType base, genIType insert, int offset, int bits) | Writes a bit range of insert into base.
genUType bitfieldInsert(genUType base, genUType insert, int offset, int bits) | Writes a bit range of insert into base.
genIType bitfieldReverse(genIType value) | Reverses the order of the 32 bits.
genUType bitfieldReverse(genUType value) | Reverses the order of the 32 bits.
genIType bitCount(genIType value) | Number of bits set.
genIType bitCount(genUType value) | Number of bits set.
genIType findLSB(genIType value) | Index of the lowest set bit, or -1.
genIType findLSB(genUType value) | Index of the lowest set bit, or -1.
genIType findMSB(genIType value) | Index of the highest significant bit, or -1.
genIType findMSB(genUType value) | Index of the highest set bit, or -1.
# derivative | 110 es300 ext=GL_OES_standard_derivatives stage=deriv | gl4
genType dFdx(genType p) | Screen-space rate of change along x.
genType dFdy(genType p) | Screen-space rate of change along y.
genType fwidth(genType p) | Sum of the absolute derivatives in x and y.
genType dFdxFine(genType p) | Per-pixel-row derivative in x. | 450 ext=GL_ARB_derivative_control stage=deriv
genType dFdyFine(genType p) | Per-pixel-column derivative in y. | 450 ext=GL_ARB_derivative_control stage=deriv
genType dFdxCoarse(genType p) | One x derivative per 2x2 quad. | 450 ext=GL_ARB_derivative_control stage=deriv
genType dFdyCoarse(genType p) | One y derivative per 2x2 quad. | 450 ext=GL_ARB_derivative_control stage=deriv
genType fwidthFine(genType p) | fwidth built from the fine derivatives. | 450 ext=GL_ARB_derivative_control stage=deriv
genType fwidthCoarse(genType p) | fwidth built from the coarse derivatives. | 450 ext=GL_ARB_derivative_control stage=deriv
# interpolation | 400 es320 ext=GL_ARB_gpu_shader5,GL_OES_shader_multisample_interpolation stage=frag | gl4
genType interpolateAtCentroid(genType interpolant) | Samples an input at a location inside both the pixel and the primitive.
genType interpolateAtSample(genType interpolant, int sample) | Samples an input at the position of one MSAA sample.
genType interpolateAtOffset(genType interpolant, vec2 offset) | Samples an input at an offset from the pixel centre.
# noise | 110 until=150 dep=130 | gl4
float noise1(genType x) | Deprecated noise function; most drivers return 0.
vec2 noise2(genType x) | Deprecated noise function; most drivers return 0.
vec3 noise3(genType x) | Deprecated noise function; most drivers return 0.
vec4 noise4(genType x) | Deprecated noise function; most drivers return 0.
# geometry-shader | 150 es320 ext=GL_EXT_geometry_shader,GL_ARB_geometry_shader4 stage=geom | gl4
void EmitVertex() | Appends a vertex with the current outputs to the primitive.
void EndPrimitive() | Finishes the current output primitive.
void EmitStreamVertex(int stream) | Emits a vertex to one transform feedback stream. | 400 ext=GL_ARB_gpu_shader5 stage=geom
void EndStreamPrimitive(int stream) | Finishes the primitive of one stream. | 400 ext=GL_ARB_gpu_shader5 stage=geom
# synchronisation | 420 es310 ext=GL_ARB_shader_image_load_store | gl4
void barrier() | Waits until every invocation of the group reaches this point. | 400 es310 ext=GL_ARB_compute_shader,GL_ARB_tessellation_shader stage=tesc,computelike
void memoryBarrier() | Orders all memory accesses of this invocation.
void memoryBarrierAtomicCounter() | Orders atomic counter accesses. | 430 es310 ext=GL_ARB_compute_shader
void memoryBarrierBuffer() | Orders buffer block accesses. | 430 es310 ext=GL_ARB_compute_shader
void memoryBarrierImage() | Orders image accesses. | 430 es310 ext=GL_ARB_compute_shader
void memoryBarrierShared() | Orders shared variable accesses. | 430 es310 ext=GL_ARB_compute_shader stage=computelike
void groupMemoryBarrier() | Orders memory accesses as seen by the work group. | 430 es310 ext=GL_ARB_compute_shader stage=computelike
# atomic-counter | 420 es310 ext=GL_ARB_shader_atomic_counters vk=never | gl4
uint atomicCounterIncrement(atomic_uint c) | Increments the counter and returns the previous value.
uint atomicCounterDecrement(atomic_uint c) | Decrements the counter and returns the new value.
uint atomicCounter(atomic_uint c) | Reads the counter.
uint atomicCounterAdd(atomic_uint c, uint data) | Atomically adds and returns the previous value. | 460 ext=GL_ARB_shader_atomic_counter_ops vk=never
uint atomicCounterSubtract(atomic_uint c, uint data) | Atomically subtracts. | 460 ext=GL_ARB_shader_atomic_counter_ops vk=never
uint atomicCounterMin(atomic_uint c, uint data) | Atomic minimum. | 460 ext=GL_ARB_shader_atomic_counter_ops vk=never
uint atomicCounterMax(atomic_uint c, uint data) | Atomic maximum. | 460 ext=GL_ARB_shader_atomic_counter_ops vk=never
uint atomicCounterAnd(atomic_uint c, uint data) | Atomic bitwise and. | 460 ext=GL_ARB_shader_atomic_counter_ops vk=never
uint atomicCounterOr(atomic_uint c, uint data) | Atomic bitwise or. | 460 ext=GL_ARB_shader_atomic_counter_ops vk=never
uint atomicCounterXor(atomic_uint c, uint data) | Atomic bitwise exclusive or. | 460 ext=GL_ARB_shader_atomic_counter_ops vk=never
uint atomicCounterExchange(atomic_uint c, uint data) | Atomically replaces the counter. | 460 ext=GL_ARB_shader_atomic_counter_ops vk=never
uint atomicCounterCompSwap(atomic_uint c, uint compare, uint data) | Replaces the counter only if it equals compare. | 460 ext=GL_ARB_shader_atomic_counter_ops vk=never
# atomic-memory | 430 es310 ext=GL_ARB_shader_storage_buffer_object,GL_ARB_compute_shader | gl4
gnum atomicAdd(inout gnum mem, gnum data) | Atomically adds to buffer or shared memory and returns the old value.
gnum atomicMin(inout gnum mem, gnum data) | Atomic minimum; returns the old value.
gnum atomicMax(inout gnum mem, gnum data) | Atomic maximum; returns the old value.
gnum atomicAnd(inout gnum mem, gnum data) | Atomic bitwise and; returns the old value.
gnum atomicOr(inout gnum mem, gnum data) | Atomic bitwise or; returns the old value.
gnum atomicXor(inout gnum mem, gnum data) | Atomic bitwise exclusive or; returns the old value.
gnum atomicExchange(inout gnum mem, gnum data) | Atomically replaces the value; returns the old one.
gnum atomicCompSwap(inout gnum mem, gnum compare, gnum data) | Replaces the value only if it equals compare; returns the old one.
float atomicAdd(inout float mem, float data) | Atomic float addition. | - ext=GL_EXT_shader_atomic_float
float atomicExchange(inout float mem, float data) | Atomic float exchange. | - ext=GL_EXT_shader_atomic_float
# vote | 460 ext=GL_ARB_shader_group_vote | gl4
bool anyInvocation(bool value) | True if any active invocation passes true.
bool allInvocations(bool value) | True if every active invocation passes true.
bool allInvocationsEqual(bool value) | True if all active invocations pass the same value.
# subgroup-basic | - ext=GL_KHR_shader_subgroup_basic | ext:KHR/KHR_shader_subgroup
void subgroupBarrier() | Execution and memory barrier across the subgroup.
void subgroupMemoryBarrier() | Orders memory accesses within the subgroup.
void subgroupMemoryBarrierBuffer() | Orders buffer accesses within the subgroup.
void subgroupMemoryBarrierImage() | Orders image accesses within the subgroup.
void subgroupMemoryBarrierShared() | Orders shared memory accesses within the subgroup. | - ext=GL_KHR_shader_subgroup_basic stage=computelike
bool subgroupElect() | True for exactly one invocation of the subgroup.
# subgroup-vote | - ext=GL_KHR_shader_subgroup_vote | ext:KHR/KHR_shader_subgroup
bool subgroupAll(bool value) | True if value is true in every active invocation.
bool subgroupAny(bool value) | True if value is true in some active invocation.
bool subgroupAllEqual(genType value) | True if all active invocations hold an equal value.
bool subgroupAllEqual(genIType value) | True if all active invocations hold an equal value.
bool subgroupAllEqual(genUType value) | True if all active invocations hold an equal value.
bool subgroupAllEqual(genBType value) | True if all active invocations hold an equal value.
# subgroup-ballot | - ext=GL_KHR_shader_subgroup_ballot | ext:KHR/KHR_shader_subgroup
genType subgroupBroadcast(genType value, uint id) | Value of the invocation with the given subgroup id.
genIType subgroupBroadcast(genIType value, uint id) | Value of the invocation with the given subgroup id.
genUType subgroupBroadcast(genUType value, uint id) | Value of the invocation with the given subgroup id.
genType subgroupBroadcastFirst(genType value) | Value of the active invocation with the lowest id.
genIType subgroupBroadcastFirst(genIType value) | Value of the active invocation with the lowest id.
genUType subgroupBroadcastFirst(genUType value) | Value of the active invocation with the lowest id.
uvec4 subgroupBallot(bool value) | Bit mask of the invocations for which value is true.
bool subgroupInverseBallot(uvec4 value) | Reads this invocation's bit of a ballot.
bool subgroupBallotBitExtract(uvec4 value, uint index) | Reads one bit of a ballot.
uint subgroupBallotBitCount(uvec4 value) | Number of bits set in a ballot.
uint subgroupBallotInclusiveBitCount(uvec4 value) | Count of set bits up to and including this invocation.
uint subgroupBallotExclusiveBitCount(uvec4 value) | Count of set bits below this invocation.
uint subgroupBallotFindLSB(uvec4 value) | Lowest set bit of a ballot.
uint subgroupBallotFindMSB(uvec4 value) | Highest set bit of a ballot.
# subgroup-shuffle | - ext=GL_KHR_shader_subgroup_shuffle | ext:KHR/KHR_shader_subgroup
genType subgroupShuffle(genType value, uint id) | Value held by an arbitrary invocation.
genUType subgroupShuffle(genUType value, uint id) | Value held by an arbitrary invocation.
genType subgroupShuffleXor(genType value, uint mask) | Value of the invocation whose id is this id xor mask.
genUType subgroupShuffleXor(genUType value, uint mask) | Value of the invocation whose id is this id xor mask.
genType subgroupShuffleUp(genType value, uint delta) | Value of the invocation delta ids below. | - ext=GL_KHR_shader_subgroup_shuffle_relative
genType subgroupShuffleDown(genType value, uint delta) | Value of the invocation delta ids above. | - ext=GL_KHR_shader_subgroup_shuffle_relative
# subgroup-quad | - ext=GL_KHR_shader_subgroup_quad | ext:KHR/KHR_shader_subgroup
genType subgroupQuadBroadcast(genType value, uint id) | Value of one invocation of the 2x2 quad.
genType subgroupQuadSwapHorizontal(genType value) | Value of the horizontal neighbour in the quad.
genType subgroupQuadSwapVertical(genType value) | Value of the vertical neighbour in the quad.
genType subgroupQuadSwapDiagonal(genType value) | Value of the diagonal neighbour in the quad.
# nv-thread | - ext=GL_NV_shader_thread_group,GL_NV_shader_thread_shuffle | ext:NV/NV_shader_thread_group
genType quadSwizzle0NV(genType a) | Broadcasts the value of quad thread 0.
genType shuffleNV(genType data, uint index, out bool valid) | NVIDIA thread shuffle.
# ray-tracing | - ext=GL_EXT_ray_tracing | ext:EXT/GLSL_EXT_ray_tracing
void traceRayEXT(accelerationStructureEXT topLevel, uint rayFlags, uint cullMask, uint sbtRecordOffset, uint sbtRecordStride, uint missIndex, vec3 origin, float Tmin, vec3 direction, float Tmax, int payload) | Casts a ray and runs the hit or miss shaders; payload is a location number. | - ext=GL_EXT_ray_tracing stage=rgen,rchit,rmiss
void executeCallableEXT(uint sbtRecordIndex, int callable) | Invokes a callable shader with the callable data at a location. | - ext=GL_EXT_ray_tracing stage=rgen,rchit,rmiss,rcall
bool reportIntersectionEXT(float hitT, uint hitKind) | Reports a procedural hit; true if it was accepted. | - ext=GL_EXT_ray_tracing stage=rint
void traceNV(accelerationStructureNV topLevel, uint rayFlags, uint cullMask, uint sbtRecordOffset, uint sbtRecordStride, uint missIndex, vec3 origin, float Tmin, vec3 direction, float Tmax, int payload) | NVIDIA ray trace. | - ext=GL_NV_ray_tracing stage=rgen,rchit,rmiss
# ray-query | - ext=GL_EXT_ray_query | ext:EXT/GLSL_EXT_ray_query
void rayQueryInitializeEXT(rayQueryEXT q, accelerationStructureEXT topLevel, uint rayFlags, uint cullMask, vec3 origin, float tMin, vec3 direction, float tMax) | Prepares an inline ray query.
bool rayQueryProceedEXT(rayQueryEXT q) | Advances traversal; false when complete.
void rayQueryTerminateEXT(rayQueryEXT q) | Ends traversal early.
void rayQueryGenerateIntersectionEXT(rayQueryEXT q, float tHit) | Commits a procedural hit.
void rayQueryConfirmIntersectionEXT(rayQueryEXT q) | Commits the current triangle candidate.
uint rayQueryGetIntersectionTypeEXT(rayQueryEXT q, bool committed) | Kind of the candidate or committed hit.
float rayQueryGetRayTMinEXT(rayQueryEXT q) | Minimum distance of the query ray.
uint rayQueryGetRayFlagsEXT(rayQueryEXT q) | Flags of the query ray.
vec3 rayQueryGetWorldRayOriginEXT(rayQueryEXT q) | World space ray origin.
vec3 rayQueryGetWorldRayDirectionEXT(rayQueryEXT q) | World space ray direction.
float rayQueryGetIntersectionTEXT(rayQueryEXT q, bool committed) | Hit distance.
int rayQueryGetIntersectionInstanceCustomIndexEXT(rayQueryEXT q, bool committed) | Application defined instance index of the hit.
int rayQueryGetIntersectionInstanceIdEXT(rayQueryEXT q, bool committed) | Instance id of the hit.
uint rayQueryGetIntersectionInstanceShaderBindingTableRecordOffsetEXT(rayQueryEXT q, bool committed) | SBT offset of the hit instance.
int rayQueryGetIntersectionGeometryIndexEXT(rayQueryEXT q, bool committed) | Geometry index of the hit.
int rayQueryGetIntersectionPrimitiveIndexEXT(rayQueryEXT q, bool committed) | Primitive index of the hit.
vec2 rayQueryGetIntersectionBarycentricsEXT(rayQueryEXT q, bool committed) | Barycentrics of a triangle hit.
bool rayQueryGetIntersectionFrontFaceEXT(rayQueryEXT q, bool committed) | Whether the front face was hit.
bool rayQueryGetIntersectionCandidateAABBOpaqueEXT(rayQueryEXT q) | Whether the candidate box is opaque.
vec3 rayQueryGetIntersectionObjectRayDirectionEXT(rayQueryEXT q, bool committed) | Object space ray direction.
vec3 rayQueryGetIntersectionObjectRayOriginEXT(rayQueryEXT q, bool committed) | Object space ray origin.
mat4x3 rayQueryGetIntersectionObjectToWorldEXT(rayQueryEXT q, bool committed) | Object to world transform of the hit.
mat4x3 rayQueryGetIntersectionWorldToObjectEXT(rayQueryEXT q, bool committed) | World to object transform of the hit.
# mesh | - ext=GL_EXT_mesh_shader | ext:EXT/GLSL_EXT_mesh_shader
void SetMeshOutputsEXT(uint vertexCount, uint primitiveCount) | Declares how many vertices and primitives the mesh shader writes. | - ext=GL_EXT_mesh_shader stage=mesh
void EmitMeshTasksEXT(uint groupCountX, uint groupCountY, uint groupCountZ) | Launches mesh shader work groups from a task shader. | - ext=GL_EXT_mesh_shader stage=task
void writePackedPrimitiveIndices4x8NV(uint indexOffset, uint packedIndices) | Writes four packed primitive indices. | - ext=GL_NV_mesh_shader stage=mesh
# demote | - ext=GL_EXT_demote_to_helper_invocation stage=frag | ext:EXT/GLSL_EXT_demote_to_helper_invocation
bool helperInvocationEXT() | Whether the invocation is currently a helper invocation.
# clock | - ext=GL_EXT_shader_realtime_clock | ext:EXT/GLSL_EXT_shader_realtime_clock
uvec2 clockRealtime2x32EXT() | Device wide real time counter as two words.
uint64_t clockRealtimeEXT() | Device wide real time counter.
uvec2 clock2x32ARB() | Subgroup local shader clock as two words. | - ext=GL_ARB_shader_clock
uint64_t clockARB() | Subgroup local shader clock. | - ext=GL_ARB_shader_clock
`;

export function functionRows(): FunctionRow[] {
  const rows: FunctionRow[] = [];
  let family = '';
  let availability = '';
  let page = '';
  for (const line of TABLE.split('\n')) {
    if (line === '') {
      continue;
    }
    if (line.startsWith('# ')) {
      [family, availability, page] = line.slice(2).split(' | ');
      continue;
    }
    // Only ` | ` separates columns; a description may contain `|x|`.
    const [signature, doc, override] = line.split(' | ');
    rows.push({ family, availability: override ?? availability, page, signature, doc });
  }
  return rows;
}

/** Subgroup reductions: `subgroup[Inclusive|Exclusive|Clustered]Op`, generated instead of spelled out. */
export function subgroupArithmeticRows(): FunctionRow[] {
  const rows: FunctionRow[] = [];
  const operations: Array<[string, string, string[]]> = [
    ['Add', 'sum', ['genType', 'genIType', 'genUType']],
    ['Mul', 'product', ['genType', 'genIType', 'genUType']],
    ['Min', 'minimum', ['genType', 'genIType', 'genUType']],
    ['Max', 'maximum', ['genType', 'genIType', 'genUType']],
    ['And', 'bitwise and', ['genIType', 'genUType', 'genBType']],
    ['Or', 'bitwise or', ['genIType', 'genUType', 'genBType']],
    ['Xor', 'bitwise xor', ['genIType', 'genUType', 'genBType']],
  ];
  for (const [name, word, types] of operations) {
    for (const type of types) {
      const add = (prefix: string, extra: string, doc: string, extension: string): void => {
        rows.push({ family: 'subgroup-arithmetic', availability: `- ext=${extension}`, page: 'ext:KHR/KHR_shader_subgroup', signature: `${type} subgroup${prefix}${name}(${type} value${extra})`, doc });
      };
      add('', '', `Subgroup-wide ${word} of value.`, 'GL_KHR_shader_subgroup_arithmetic');
      add('Inclusive', '', `Running ${word} including this invocation.`, 'GL_KHR_shader_subgroup_arithmetic');
      add('Exclusive', '', `Running ${word} of the invocations before this one.`, 'GL_KHR_shader_subgroup_arithmetic');
      add('Clustered', ', uint clusterSize', `${word} within clusters of the given size.`, 'GL_KHR_shader_subgroup_clustered');
    }
  }
  return rows;
}
