// Checker rules: `§` marks where the expected diagnostic starts.
import { describe, expect, it } from 'vitest';
import { build, main, problems } from './support';
import type { Setup } from './support';

type Negative = [string, string, string, Setup?];
type Positive = [string, string, Setup?];

const vert: Setup = { stage: 'vertex' };
const comp: Setup = { stage: 'compute' };
const vk: Setup = { api: 'vulkan' };
const es: Setup = { version: '300 es' };
const v120: Setup = { version: '120' };
const v330: Setup = { version: '330 core' };

export const NEGATIVE: Negative[] = [
  ['undeclared identifier', 'GLSL2020', main('float a = §nope;')],
  ['undeclared assignment target', 'GLSL2020', main('§x = 1.0;')],
  ['undeclared function', 'GLSL2021', main('float a = §sine(1.0);')],
  ['function used before declaration', 'GLSL2022', main('§f();') + 'void f() {}\n'],
  ['unknown type', 'GLSL2023', main('§vec5 a;')],
  ['missing main', 'GLSL2024', '#define A 1\nfloat f() { return 1.0; }\n'],
  ['main returning int', 'GLSL2025', 'int §main() { return 0; }\n'],
  ['main with parameters', 'GLSL2025', 'void §main(int a) {}\n'],
  ['direct recursion', 'GLSL2026', 'int §f(int n) { return f(n - 1); }\n' + main('int a = f(2);')],
  ['calling a variable', 'GLSL2027', main('float a = 1.0;\n§a();')],
  ['zero sized array', 'GLSL2028', main('float a[§0];')],
  ['negative array size', 'GLSL2028', main('float a[§-1];')],
  ['non constant array size', 'GLSL2028', 'uniform int n;\n' + main('float a[§n];')],
  ['const without value', 'GLSL2029', main('const float §a;')],
  ['float to int', 'GLSL3001', main('int a = §1.5;')],
  ['vec3 to vec4', 'GLSL3001', main('vec4 a = §vec3(1.0);')],
  ['bool to float', 'GLSL3001', main('float a = §true;')],
  ['assignment mismatch', 'GLSL3001', main('int a = 0;\na = §2.0;')],
  ['int to float in GLSL ES', 'GLSL3001', 'precision highp float;\n' + main('float a = §1;'), es],
  ['int to float in GLSL 1.10', 'GLSL3001', main('float a = §1;'), { version: '110' }],
  ['wrong argument to user function', 'GLSL3005', 'void f(int a) {}\n' + main('§f(1.0);')],
  ['vector size mismatch', 'GLSL3002', main('vec3 a = §vec3(1.0) + vec2(1.0);')],
  ['bool arithmetic', 'GLSL3002', main('bool a = §true + false;')],
  ['modulo on floats', 'GLSL3002', main('float a = §1.0 % 2.0;')],
  ['comparison of vectors', 'GLSL3002', main('bool a = §vec2(1) < vec2(2);')],
  ['logical and on ints', 'GLSL3002', main('bool a = §1 && 2;')],
  ['matrix dimension mismatch', 'GLSL3002', main('vec3 a = §mat3(1.0) * vec4(1.0);')],
  ['bit operation on floats', 'GLSL3002', main('float a = §1.0 & 2.0;')],
  ['negated bool', 'GLSL3003', main('bool a = §-true;')],
  ['not on int', 'GLSL3003', main('bool a = §!1;')],
  ['int condition', 'GLSL3004', main('if (§1) {}')],
  ['float while condition', 'GLSL3004', main('while (§1.0) {}')],
  ['ternary condition', 'GLSL3004', main('float a = §1 ? 2.0 : 3.0;')],
  ['builtin overload', 'GLSL3005', main('float a = §dot(vec3(1.0), vec2(1.0));')],
  ['builtin arity', 'GLSL3005', main('float a = §sin(1.0, 2.0);')],
  ['ambiguous call', 'GLSL3006', 'void f(float a, int b) {}\nvoid f(int a, float b) {}\n' + main('§f(1, 2);')],
  ['constructor too few', 'GLSL3007', main('vec3 v = §vec3(1.0, 2.0);')],
  ['constructor unused arguments', 'GLSL3007', main('vec2 v = §vec2(1.0, 2.0, 3.0);')],
  ['array constructor count', 'GLSL3007', main('float a[3] = §float[3](1.0, 2.0);')],
  ['struct constructor count', 'GLSL3007', 'struct S { float a; float b; };\n' + main('S s = §S(1.0);')],
  ['matrix from matrix plus scalar', 'GLSL3007', main('mat3 m = §mat3(mat2(1.0), 1.0);')],
  ['mixed swizzle sets', 'GLSL3008', main('vec4 v = vec4(1); float a = v.§xg.x;')],
  ['swizzle out of range', 'GLSL3008', main('vec2 v = vec2(1); float a = v.§z;')],
  ['swizzle too long', 'GLSL3008', main('vec4 v = vec4(1); vec4 a = v.§xyzwx;')],
  ['unknown struct member', 'GLSL3009', 'struct S { float a; };\n' + main('S s = S(1.0); float b = s.§b;')],
  ['member on matrix', 'GLSL3009', main('mat2 m = mat2(1); float a = m.§x;')],
  ['indexing a float', 'GLSL3010', main('float f = 1.0; float a = §f[0];')],
  ['float index', 'GLSL3011', main('float a[2]; a[§1.0] = 1.0;')],
  ['vector index out of range', 'GLSL3012', main('vec3 v = vec3(0); float a = v[§3];')],
  ['array index out of range', 'GLSL3012', main('float a[2]; a[§-1] = 0.0;')],
  ['assign to expression', 'GLSL3013', main('float a = 1.0;\n§(a + 1.0) = 2.0;')],
  ['assign to literal', 'GLSL3013', main('§1.0 = 2.0;')],
  ['assign to uniform', 'GLSL3014', 'uniform float u;\n' + main('§u = 1.0;')],
  ['assign to const', 'GLSL3014', main('const float c = 1.0;\n§c = 2.0;')],
  ['assign to input', 'GLSL3014', 'in float i;\n' + main('§i = 1.0;')],
  ['assign to uniform block member', 'GLSL3014', 'uniform B { float x; };\n' + main('§x = 1.0;')],
  ['assign to built-in input', 'GLSL3014', main('§gl_FragCoord.x = 1.0;')],
  ['increment a uniform', 'GLSL3014', 'uniform int u;\n' + main('§u++;')],
  ['out argument must be writable', 'GLSL3014', 'uniform float u;\nvoid f(out float a) { a = 1.0; }\n' + main('f(§u);')],
  ['out argument must be an l-value', 'GLSL3013', main('float a = modf(1.5, §2.0);')],
  ['missing return value', 'GLSL3015', 'float f() { §return; }\n' + main('float a = f();')],
  ['value from void function', 'GLSL3015', main('return §1.0;')],
  ['const from uniform', 'GLSL3016', 'uniform float u;\nconst float c = §u;\n' + main('')],
  ['ternary branch types', 'GLSL3018', 'uniform bool b;\n' + main('float a = §b ? 1.0 : vec2(1.0);')],
  ['global sampler without uniform', 'GLSL3019', 'sampler2D §s;\n' + main('')],
  ['local sampler', 'GLSL3019', main('sampler2D §s;')],
  ['initializer list size', 'GLSL3020', main('vec2 v = §{1.0};')],
  ['length of a float', 'GLSL3022', main('float f = 1.0; int n = §f.length();')],
  ['void in initializer', 'GLSL3023', 'void f() {}\n' + main('float a = §f();')],
  ['write readonly buffer', 'GLSL3024', 'layout(binding = 0) readonly buffer B { float v; };\n' + main('§v = 1.0;')],
  ['float switch', 'GLSL3025', main('switch (§1.0) { default: break; }')],
  ['duplicate case', 'GLSL3026', main('switch (1) { case 1: break; §case 1: break; }')],
  ['break outside loop', 'GLSL3028', main('§break;')],
  ['continue in switch only', 'GLSL3028', main('switch (1) { default: §continue; }')],
  ['no return statement', 'GLSL3029', 'float §f() { }\n' + main('float a = f();')],
  ['compute out variable', 'GLSL4001', 'layout(local_size_x = 1) in;\n§out float x;\n' + main(''), comp],
  ['shared in fragment', 'GLSL4001', '§shared float x;\n' + main('')],
  ['int fragment input without flat', 'GLSL4002', 'in int §id;\n' + main('')],
  ['unknown layout id', 'GLSL4003', 'layout(§locaton = 0) out vec4 c;\n' + main('')],
  ['binding on an input', 'GLSL4004', 'layout(§binding = 0) in vec3 p;\n' + main('')],
  ['local_size in fragment', 'GLSL4004', 'layout(§local_size_x = 1) in;\n' + main('')],
  ['location without value', 'GLSL4005', 'layout(§location) out vec4 c;\n' + main('')],
  ['std140 with value', 'GLSL4005', 'layout(§std140 = 1) uniform B { float x; };\n' + main('')],
  ['overlapping outputs', 'GLSL4006', 'layout(location = 0) out vec4 a;\nlayout(location = 0) out vec4 §b;\n' + main('')],
  ['matrix covers several locations', 'GLSL4006', 'layout(location = 0) in mat4 m;\nlayout(location = 3) in vec4 §v;\n' + main(''), vert],
  ['dvec4 takes two locations', 'GLSL4006', 'layout(location = 0) flat in dvec4 a;\nlayout(location = 1) flat in vec4 §b;\n' + main('')],
  ['array takes several locations', 'GLSL4006', 'layout(location = 0) in vec4 a[3];\nlayout(location = 2) in vec4 §b;\n' + main('')],
  ['duplicate sampler binding', 'GLSL4007', 'layout(binding = 0) uniform sampler2D a;\nlayout(binding = 0) uniform sampler2D §b;\n' + main('')],
  ['two packings', 'GLSL4008', 'layout(std140, §std430, binding = 0) buffer B { float x; };\n' + main('')],
  ['ES fragment without precision', 'GLSL4009', 'out vec4 §c;\n' + main('c = vec4(0);'), es],
  ['local uniform', 'GLSL4010', main('§uniform float u;')],
  ['push constant too large', 'GLSL4013', 'layout(push_constant) uniform §P { mat4 a; mat4 b; mat4 c; } p;\n' + main(''), vk],
  ['huge work group', 'GLSL4014', '§layout(local_size_x = 4096) in;\n' + main(''), comp],
  ['vulkan input without location', 'GLSL4015', 'in vec3 §p;\n' + main(''), vk],
  ['vulkan sampler without binding', 'GLSL4015', 'uniform sampler2D §s;\n' + main(''), vk],
  ['vulkan block without binding', 'GLSL4015', 'uniform §B { float x; };\n' + main(''), vk],
  ['vulkan loose uniform', 'GLSL4016', 'uniform float §t;\n' + main(''), vk],
  ['discard in vertex', 'GLSL4017', main('§discard;'), vert],
  ['uniform block too large', 'GLSL4018', 'uniform §B { mat4 m[1000]; };\n' + main('')],
  ['texture() in 1.20', 'GLSL5001', 'uniform sampler2D s;\n' + main('vec4 c = §texture(s, vec2(0));'), v120],
  ['fma in 3.30', 'GLSL5002', main('float a = §fma(1.0, 2.0, 3.0);'), v330],
  ['compute in 3.30', 'GLSL5001', main(''), { stage: 'compute', version: '330 core' }],
  ['subgroup without extension', 'GLSL5002', main('bool b = §subgroupElect();'), comp],
  ['ray tracing without extension', 'GLSL5002', main('uvec3 id = §gl_LaunchIDEXT;'), { stage: 'raygen', api: 'vulkan' }],
  ['nonuniform without extension', 'GLSL5002', main('int i = §nonuniformEXT(1);')],
  ['gl_FragColor in core', 'GLSL5003', main('§gl_FragColor = vec4(1);'), v330],
  ['texture2D in core', 'GLSL5003', 'uniform sampler2D s;\n' + main('vec4 c = §texture2D(s, vec2(0));'), v330],
  ['fixed function matrix in core', 'GLSL5003', main('mat4 m = §gl_ModelViewMatrix;'), vert],
  ['gl_FragCoord in vertex', 'GLSL5005', main('vec4 a = §gl_FragCoord;'), vert],
  ['gl_Position in fragment', 'GLSL5005', main('§gl_Position = vec4(0);')],
  ['dFdx in vertex', 'GLSL5005', main('float a = §dFdx(1.0);'), vert],
  ['EmitVertex in fragment', 'GLSL5005', main('§EmitVertex();')],
  ['gl_VertexID in vulkan', 'GLSL5006', main('int i = §gl_VertexID;'), { stage: 'vertex', api: 'vulkan' }],
  ['gl_VertexIndex in GL', 'GLSL5006', main('int i = §gl_VertexIndex;'), vert],
  ['gl_FragColor mixed with out', 'GLSL5007', 'out vec4 c;\n' + main('§gl_FragColor = vec4(1);'), { version: '130' }],
  ['uninitialised read', 'GLSL6001', main('float a;\nfloat b = §a;')],
  ['code after return', 'GLSL6002', main('return;\n§float a = 1.0;')],
  ['missing path return', 'GLSL6003', 'uniform bool b;\nfloat §f() { if (b) return 1.0; }\n' + main('float a = f();')],
  ['integer division by zero', 'GLSL6006', main('int a = 1 / §0;')],
  ['two diagnostics keep positions', 'GLSL2020', main('int ok = 1;\nfloat b = 2.0 * §missing + 1.0;')],
];

export const POSITIVE: Positive[] = [
  ['implicit int to float', main('float a = 1;')],
  ['implicit uint to float', main('float a = 1u;')],
  ['int to uint', main('uint a = 1;')],
  ['float to double', main('double a = 1.0;')],
  ['ivec to vec', main('vec3 v = ivec3(1);')],
  ['vector scalar arithmetic', main('vec3 v = vec3(1) * 2.0 + 1.0;')],
  ['matrix vector product', main('vec3 v = mat3(1.0) * vec3(1.0);')],
  ['vector matrix product', main('vec2 v = vec3(1.0) * mat2x3(1.0);')],
  ['non square product', main('mat3x2 a = mat3x2(1); mat2x3 b = mat2x3(1); mat2 c = a * b;')],
  ['matrix column', main('mat4 m = mat4(1); vec4 c = m[3];')],
  ['mat3 from mat4', main('mat3 m = mat3(mat4(1.0));')],
  ['vector from mixed parts', main('vec4 v = vec4(vec2(1.0), 1, true);')],
  ['vec3 from vec4', main('vec3 v = vec3(vec4(1.0));')],
  ['mat2 from vec4', main('mat2 m = mat2(vec4(1.0));')],
  ['array constructor unsized', main('float a[] = float[](1.0, 2.0); int n = a.length(); float b[2] = a;')],
  ['struct constructor and member', 'struct S { vec3 p; float r; };\n' + main('S s = S(vec3(0), 1); s.r = 2.0; bool b = s == S(vec3(1), 1.0);')],
  ['swizzle write', main('vec4 v = vec4(0); v.zx = vec2(1); v.a = 1.0;')],
  ['scalar swizzle in 4.60', main('float f = 1.0; vec3 v = f.xxx;')],
  ['user overload picks exact', 'int f(int a) { return a; }\nfloat f(float a) { return a; }\n' + main('int a = f(1); float b = f(1.0);')],
  ['prototype before use', 'void f();\n' + main('f();') + 'void f() {}\n'],
  ['out parameter initialises', 'void f(out float a) { a = 1.0; }\n' + main('float x; f(x); float y = x;')],
  ['builtin out parameter initialises', main('float i; float f = modf(1.5, i); float y = i;')],
  ['assigned in both branches', 'uniform bool b;\n' + main('float a; if (b) { a = 1.0; } else { a = 2.0; } float c = a;')],
  ['loop carried value', main('float a; for (int i = 0; i < 2; i++) { if (i > 0) { float b = a; } a = 1.0; }')],
  ['return in both branches', 'uniform bool b;\nfloat f() { if (b) { return 1.0; } else { return 2.0; } }\n' + main('float a = f();')],
  ['return in switch with default', 'uniform int i;\nfloat f() { switch (i) { case 0: return 0.0; default: return 1.0; } }\n' + main('float a = f();')],
  ['discard in fragment', main('discard;')],
  ['constant expressions size arrays', 'const int N = 2 * 3;\n' + main('float a[N + 1]; a[N] = 1.0;')],
  ['gl_WorkGroupSize sizes arrays', 'layout(local_size_x = 8) in;\nshared float s[gl_WorkGroupSize.x * 2u];\n' + main('s[15] = 0.0;'), comp],
  ['runtime sized buffer array', 'layout(binding = 0) buffer B { float d[]; };\n' + main('int n = d.length(); d[n - 1] = 0.0;')],
  ['buffer block is writable', 'layout(binding = 0) buffer B { float v; } b;\n' + main('b.v = 1.0; b.v += 2.0;')],
  ['shared variables', 'layout(local_size_x = 1) in;\nshared uint c;\n' + main('atomicAdd(c, 1u); barrier();'), comp],
  ['image store', 'layout(binding = 0, rgba8) uniform writeonly image2D img;\nlayout(local_size_x = 1) in;\n' + main('imageStore(img, ivec2(0), vec4(1));'), comp],
  ['location components', 'layout(location = 0, component = 0) out vec2 a;\nlayout(location = 0, component = 2) out vec2 b;\n' + main('')],
  ['dual source blending', 'layout(location = 0, index = 0) out vec4 a;\nlayout(location = 0, index = 1) out vec4 b;\n' + main('')],
  ['arrayed geometry inputs', 'layout(triangles) in;\nlayout(location = 0) in vec3 n[3];\nlayout(location = 1) in vec3 m[3];\nlayout(triangle_strip, max_vertices = 3) out;\n' + main('gl_Position = gl_in[0].gl_Position + vec4(n[0] + m[1], 0); EmitVertex();'), { stage: 'geometry' }],
  ['texture families', 'uniform sampler2D a; uniform isampler3D b; uniform samplerCubeShadow c; uniform sampler2DArray d;\n' + main('vec4 x = texture(a, vec2(0)) + textureLod(a, vec2(0), 1.0) + texelFetch(a, ivec2(0), 0); ivec4 y = texture(b, vec3(0)); float z = texture(c, vec4(0)); ivec3 s = textureSize(d, 0); vec4 g = textureGather(a, vec2(0), 1);')],
  ['legacy 1.20', 'uniform sampler2D s;\nvarying vec2 uv;\n' + main('gl_FragColor = texture2D(s, uv);'), v120],
  ['legacy ES 1.00', 'precision mediump float;\nuniform sampler2D s;\nvarying vec2 uv;\n' + main('gl_FragColor = texture2D(s, uv);'), { version: '100' }],
  ['ES with precision', 'precision mediump float;\nout vec4 c;\n' + main('c = vec4(1.0);'), es],
  ['vulkan resources', 'layout(location = 0) in vec2 uv;\nlayout(location = 0) out vec4 c;\nlayout(set = 0, binding = 0) uniform texture2D t;\nlayout(set = 0, binding = 1) uniform sampler s;\nlayout(push_constant) uniform P { vec4 tint; } p;\n' + main('c = texture(sampler2D(t, s), uv) * p.tint;'), vk],
  ['extension enables a function', '#extension GL_ARB_gpu_shader5 : require\n' + main('float a = fma(1.0, 2.0, 3.0);'), v330],
  ['subgroup with extension', '#extension GL_KHR_shader_subgroup_arithmetic : require\n#extension GL_KHR_shader_subgroup_basic : require\nlayout(local_size_x = 1) in;\n' + main('float s = subgroupAdd(1.0) + float(gl_SubgroupSize);'), comp],
  ['include fragment without version', 'float helper(float x) { return x * 2.0; }\n', { version: '' }],
  ['macros', '#define SQ(x) ((x) * (x))\n' + main('float a = SQ(2.0);')],
  ['method-like length of vector', main('vec4 v = vec4(0); int n = v.length();')],
  ['comparison and logic', main('bool a = 1 < 2.0 && vec2(1) == vec2(1) || !false ^^ true;')],
  ['compound shifts', main('int a = 1; a <<= 2; a |= 3; uvec2 u = uvec2(1); u >>= 1;')],
];

describe('checker: diagnostics with positions', () => {
  it.each(NEGATIVE)('%s → %s', (_name, code, source, setup) => {
    const marker = source.indexOf('§');
    const { model, shift } = build(source.replace('§', ''), setup);
    const found = model.diagnostics.filter((d) => d.code === code);
    const listing = model.diagnostics.map((d) => `${d.code}@${d.range.start - shift} ${d.message}`).join('\n');
    if (marker < 0) {
      // File level rules point at the #version line.
      expect(found.length, listing).toBe(1);
    } else {
      expect(found.map((d) => d.range.start), listing).toContain(marker + shift);
    }
  });
});

describe('checker: accepted code', () => {
  it.each(POSITIVE)('%s', (_name, source, setup) => {
    expect(problems(build(source, setup).model)).toEqual([]);
  });
});

describe('checker: hints and configuration', () => {
  const codes = (source: string, setup?: Setup): string[] => build(source, setup).model.diagnostics.map((d) => d.code);
  it.each([
    ['exact float comparison', 'GLSL6007', 'uniform float a;\n' + main('bool b = a == 0.1;')],
    ['implicit int variable conversion', 'GLSL6005', 'uniform int n;\n' + main('float a = n;')],
    ['shadowing', 'GLSL6008', 'float x;\n' + main('float x = 1.0;')],
    ['two depth writes', 'GLSL6009', main('gl_FragDepth = 0.0; gl_FragDepth = 1.0;')],
    ['unused local', 'GLSL2004', main('float unused = 1.0;')],
    ['deprecated function', 'GLSL5004', 'uniform sampler2D s;\nout vec4 c;\n' + main('c = texture2D(s, vec2(0));')],
  ])('reports %s', (_name, code, source) => {
    expect(codes(source, _name === 'deprecated function' ? { version: '130' } : undefined)).toContain(code);
  });

  it('applies a severity per code and per group, and can switch a rule off', () => {
    const source = 'uniform float a;\n' + main('bool b = a == 0.1;\nfloat x = nope;');
    const { model } = build(source, { options: { severity: { GLSL6xxx: 'off', GLSL2020: 'warning' } } });
    expect(model.diagnostics.some((d) => d.code === 'GLSL6007')).toBe(false);
    expect(model.diagnostics.find((d) => d.code === 'GLSL2020')?.severity).toBe('warning');
  });

  it('reports one mistake once, without cascading', () => {
    expect(problems(build(main('float a = nope * 2.0 + nope2.x; vec3 v = vec3(a);')).model)).toHaveLength(2);
  });

  it('only warns about unknown names in an include fragment', () => {
    const { model } = build('float helper(float x) { return x * scale; }\n', { version: '' });
    expect(model.diagnostics.find((d) => d.code === 'GLSL2020')?.severity).toBe('warning');
  });

  it('keeps UTF-16 positions after Persian text and emoji', () => {
    const { model, text } = build('// سلام دنیا 😀\n' + main('float a = nope; // مقدار 🌟'));
    const diagnostic = model.diagnostics.find((d) => d.code === 'GLSL2020')!;
    expect(text.slice(diagnostic.range.start, diagnostic.range.end)).toBe('nope');
  });

  it('downgrades unknown names when an unlisted vendor extension is enabled', () => {
    const { model } = build('#extension GL_NV_gpu_shader5 : enable\n' + main('float a = mysteryNV(1.0);'));
    expect(model.diagnostics.find((d) => d.code === 'GLSL2021')?.severity).toBe('warning');
  });
});
