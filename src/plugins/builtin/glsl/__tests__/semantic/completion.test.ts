// Completion scenarios: `$|$` is the caret; items listed with `!` in front must not be offered.
import { describe, expect, it } from 'vitest';
import { completionsAt } from '../../engine/service';
import { atCursor, main } from './support';
import type { Setup } from './support';

type Case = [string, string, string, Setup?];

const vert: Setup = { stage: 'vertex' };
const comp: Setup = { stage: 'compute' };
const geom: Setup = { stage: 'geometry' };
const vk: Setup = { api: 'vulkan' };
const none: Setup = { version: '' };
const v120: Setup = { version: '120' };
const v330: Setup = { version: '330 core' };

const S = 'struct Light { vec3 position; float power; };\n';

const CASES: Case[] = [
  // comments and strings
  ['nothing in a line comment', '// vec$|$', '!vec3 !vec2'],
  ['nothing in a block comment', '/* sin$|$ */', '!sin'],
  ['doc tags in doc comments', '/** @$|$ */', 'param return !sin'],
  ['nothing inside an include string prefix without lister', '#include "a$|$"', '!vec3'],
  // directives
  ['directive names', '#$|$', 'define extension include pragma !endif', { version: '' }],
  ['version first', '#ver$|$', 'version', none],
  ['endif only inside a conditional', '#ifdef A\n#$|$', 'endif else elif'],
  ['version values', '#version $|$', '460~core 330~core 300~es', none],
  ['extension names filtered by API', '#extension $|$', 'GL_EXT_control_flow_attributes GL_ARB_gpu_shader5 !GL_OES_standard_derivatives'],
  ['extension names for Vulkan', '#extension GL_$|$', 'GL_EXT_ray_tracing !GL_ARB_compute_shader', vk],
  ['extension behaviours', '#extension GL_EXT_mesh_shader : $|$', 'require enable warn disable'],
  ['behaviours of all', '#extension all : $|$', 'warn disable !require'],
  ['pragma arguments', '#pragma $|$', 'optimize(on) debug(on) once'],
  ['macros in #ifdef', '#define FOO 1\n#ifdef $|$', 'FOO !vec3'],
  ['defined in #if', '#if $|$', 'defined'],
  // members
  ['swizzles of a vec4', main('vec4 v; v.$|$'), 'x y z w r g b a s t p q xy rgb xyzw length !position'],
  ['swizzles of a vec2', main('vec2 v; v.$|$'), 'x y xy rg st !z !b !p'],
  ['no set mixing', main('vec4 v; v.x$|$'), 'x xy xz !xr !r !g'],
  ['colour set continues', main('vec3 v; v.r$|$'), 'r rg rb !rx !x'],
  ['four components is the end', main('vec4 v; v.xyzw$|$'), '!xyzwx'],
  ['struct members', S + main('Light l; l.$|$'), 'position power !x'],
  ['members through an array', S + main('Light l[2]; l[1].$|$'), 'position power'],
  ['members of a function result', S + 'Light make() { return Light(vec3(0), 1.0); }\n' + main('make().$|$'), 'position power'],
  ['members of a constructor', S + main('Light(vec3(0), 1.0).$|$'), 'position power'],
  ['members through parentheses', S + main('Light l; (l).$|$'), 'position power'],
  ['swizzle of a member', S + main('Light l; l.position.$|$'), 'x y z !w'],
  ['swizzle of a call', main('normalize(vec3(1)).$|$'), 'x xyz !w'],
  ['swizzle of a texture sample', 'uniform sampler2D s;\n' + main('texture(s, vec2(0)).$|$'), 'rgb a'],
  ['block instance members', 'uniform B { mat4 view; vec4 tint; } cam;\n' + main('cam.$|$'), 'view tint'],
  ['gl_in members', 'layout(points) in;\nlayout(points, max_vertices = 1) out;\n' + main('gl_in[0].$|$'), 'gl_Position gl_PointSize gl_ClipDistance', geom],
  ['buffer reference members', '#extension GL_EXT_buffer_reference : require\nlayout(buffer_reference) buffer Node { float value; Node next; };\nlayout(push_constant) uniform P { Node head; };\n' + main('head.next.$|$'), 'value next', vk],
  ['array length', main('float a[3]; a.$|$'), 'length !x'],
  ['matrix length', main('mat3 m; m.$|$'), 'length'],
  ['member in the middle of a statement list', S + main('Light l;\nl.$|$\nfloat after = 1.0;'), 'position power'],
  ['member inside an unfinished call', S + main('Light l; float x = max(l.$|$'), 'position power'],
  // layout
  ['layout ids of a vertex input', 'layout($|$) in vec3 p;', 'location component !binding !set !std140 !local_size_x !rgba8', vert],
  ['layout ids of a fragment output', 'layout($|$) out vec4 c;', 'location index !binding !xfb_offset~missing'],
  ['layout ids of a uniform block', 'layout($|$) uniform B { float x; };', 'binding std140 row_major !std430~missing !location~missing !local_size_x'],
  ['layout ids of a buffer block', 'layout($|$) buffer B { float x[]; };', 'binding std430 std140 !push_constant !rgba8'],
  ['set only for Vulkan', 'layout($|$) uniform sampler2D s;', 'set binding', vk],
  ['no set for OpenGL', 'layout($|$) uniform sampler2D s;', 'binding !set !push_constant'],
  ['push_constant for Vulkan blocks', 'layout($|$) uniform P { float x; };', 'push_constant set', vk],
  ['float image formats', 'layout($|$) uniform image2D i;', 'rgba8 rgba32f r11f_g11f_b10f !rgba32i !r32ui binding'],
  ['int image formats', 'layout($|$) uniform iimage2D i;', 'rgba32i r8i !rgba8 !r32ui'],
  ['uint image formats', 'layout($|$) uniform uimage2D i;', 'r32ui !rgba8 !r32i'],
  ['compute local size', 'layout($|$) in;', 'local_size_x local_size_y local_size_z !location !max_vertices', comp],
  ['geometry output layout', 'layout($|$) out;', 'max_vertices triangle_strip line_strip points !triangles_adjacency !local_size_x', geom],
  ['geometry input layout', 'layout($|$) in;', 'triangles lines points invocations !max_vertices !triangle_strip', geom],
  ['used ids are not repeated', 'layout(location = 0, $|$) out vec4 c;', 'index !location'],
  ['next free location', 'layout(location = 0) in vec4 a;\nlayout(location = 1) in mat2 m;\nlayout(location = $|$) in vec3 p;', '3', vert],
  ['next free binding', 'layout(binding = 0) uniform sampler2D a;\nlayout(binding = $|$) uniform sampler2D b;', '1'],
  // global declarations
  ['global keywords', '$|$', 'uniform in out const struct layout precision vec4 sampler2D !if !return !attribute !varying !sin'],
  ['no in/out in compute', '$|$', 'uniform shared buffer !in !out !discard', comp],
  ['attribute only in legacy vertex', '$|$', 'attribute varying uniform', { stage: 'vertex', version: '120' }],
  ['no attribute in legacy fragment', '$|$', 'varying !attribute', v120],
  ['stage skeleton snippet', 'mai$|$', 'main', vert],
  ['user structs are types', S + '$|$', 'Light'],
  ['types after a storage qualifier', 'uniform $|$', 'vec4 mat4 sampler2D !uniform !sin !if'],
  ['types after layout', 'layout(location = 0) $|$', 'in out uniform vec4'],
  ['types inside a struct', 'struct S { $|$ };', 'vec3 float !if !uniform !sin'],
  ['types inside a block', 'uniform B { $|$ };', 'vec3 mat4 !if !sin'],
  ['no names while declaring', 'float $|$', '!sin !float'],
  ['no names after struct', 'struct $|$', '!vec3'],
  // statements and expressions
  ['locals and builtins', main('float alpha = 1.0;\nfloat b = $|$'), 'alpha sin vec3 gl_FragCoord !b~missing'],
  ['names declared later are hidden', main('float a = $|$;\nfloat later = 1.0;'), '!later'],
  ['out of scope names are hidden', main('if (true) { float inner = 1.0; }\nfloat a = $|$'), '!inner'],
  ['parameters are visible', 'void f(float amount) { float b = $|$ }\n', 'amount'],
  ['globals are visible', 'uniform float uTime;\n' + main('float b = $|$'), 'uTime'],
  ['user functions', 'float helper(float x) { return x; }\n' + main('float b = $|$'), 'helper !main'],
  ['stage filtered built-ins: fragment', main('vec4 a = $|$'), 'gl_FragCoord dFdx !gl_Position !gl_VertexID !EmitVertex'],
  ['stage filtered built-ins: vertex', main('vec4 a = $|$'), 'gl_VertexID !gl_FragCoord !dFdx !gl_GlobalInvocationID', vert],
  ['stage filtered built-ins: compute', main('uvec3 a = $|$'), 'gl_GlobalInvocationID barrier !gl_FragCoord', comp],
  ['Vulkan vertex index', main('int a = $|$'), 'gl_VertexIndex !gl_VertexID', { stage: 'vertex', api: 'vulkan' }],
  ['version filtered functions', main('float a = $|$'), '!fma !texelFetchOffset~missing sin', v330],
  ['extension adds functions', '#extension GL_ARB_gpu_shader5 : require\n' + main('float a = $|$'), 'fma', v330],
  ['legacy names offered in 1.20', main('vec4 a = $|$'), 'texture2D !texelFetch', v120],
  ['no legacy names in core', main('vec4 a = $|$'), 'texture !texture2D !gl_FragColor', { version: '430 core' }],
  ['macros with parameters', '#define SQ(x) ((x)*(x))\n' + main('float a = $|$'), 'SQ'],
  ['statement keywords at statement start', main('$|$'), 'if for while return switch float discard !break !case !else'],
  ['break inside loops only', main('for (;;) { $|$ }'), 'break continue'],
  ['case inside switch', main('switch (1) { $|$ }'), 'case default break !continue'],
  ['else after an if', main('if (true) { }\n$|$'), 'else'],
  ['no statement keywords in expressions', main('float a = 1.0 + $|$'), '!if !for !return !while sin'],
  ['no discard in vertex', main('$|$'), 'return !discard', vert],
  ['constructors in expressions', S + main('float q = 1.0;\nLight l = $|$'), 'Light q'],
  ['case labels are constants', 'const int RED = 1;\n#define BLUE 2\nuniform int u;\n' + main('switch (u) { case $|$ }'), 'RED BLUE !u !sin'],
  ['booleans for conditions', main('if ($|$'), 'true false'],
  ['nothing after a number', main('float a = 1.$|$'), '!x !sin'],
  ['inside an unclosed function', 'uniform float uTime;\nvoid main() {\n  float a = uT$|$', 'uTime'],
  ['after a broken statement', main('float a = (1.0 + ;\nfloat keep = 2.0;\nfloat b = $|$'), 'keep a'],
  ['truncated file in a for header', 'void main() { for (int i = 0; i < $|$', 'i'],
  ['inside an unterminated call', main('float t = 0.0; float a = sin($|$'), 't radians'],
  ['global initializer', 'const float A = 1.0;\nconst float B = $|$;', 'A sin !uniform'],
  ['assignment swizzles never repeat a component', main('vec4 v; v.x$|$ = vec2(1);'), 'x xy xz !xx !xyx'],
  ['reading swizzles may repeat', main('vec4 v; float a = v.x$|$;'), 'x xx xy'],
  ['members of an array element from a call index', S + main('Light l[2]; l[int(1.0)].$|$'), 'position power'],
  ['uniform block members without instance', 'uniform B { float exposure; };\n' + main('float a = $|$'), 'exposure !B'],
  ['struct fields are not globals', S + main('float a = $|$'), '!position !power'],
  ['push constant value hints', 'const int SLOT = 2;\nlayout(binding = $|$) uniform sampler2D s;', 'SLOT 0'],
  ['mesh built-ins in mesh shaders', '#extension GL_EXT_mesh_shader : require\n' + main('$|$'), 'SetMeshOutputsEXT gl_MeshVerticesEXT !EmitMeshTasksEXT !gl_FragCoord', { stage: 'mesh', api: 'vulkan' }],
  ['ray built-ins in ray generation', '#extension GL_EXT_ray_tracing : require\n' + main('$|$'), 'traceRayEXT gl_LaunchIDEXT !reportIntersectionEXT !gl_HitTEXT', { stage: 'raygen', api: 'vulkan' }],
  ['subgroup functions need their extension', main('bool b = $|$'), '!subgroupElect !subgroupAll', comp],
  ['include fragment still completes', 'float f(float value) { return $|$; }', 'value abs', none],
];

/** `460~core` stands for a label with a space; `name~missing` entries are ignored expectations (documentation). */
const parse = (list: string): { present: string[]; absent: string[] } => {
  const words = list.split(' ').filter((w) => !w.endsWith('~missing'));
  return {
    present: words.filter((w) => !w.startsWith('!')).map((w) => w.replace('~', ' ')),
    absent: words.filter((w) => w.startsWith('!')).map((w) => w.slice(1)),
  };
};

describe('completion scenarios', () => {
  it.each(CASES)('%s', (_name, source, list, setup) => {
    const { model, offset } = atCursor(source, setup);
    const labels = completionsAt(model, offset).items.map((item) => item.label);
    const { present, absent } = parse(list);
    expect(present.filter((label) => !labels.includes(label)), `offered: ${labels.slice(0, 60).join(' ')}`).toEqual([]);
    expect(absent.filter((label) => labels.includes(label))).toEqual([]);
  });
});

describe('completion ranking and details', () => {
  const items = (source: string, setup?: Setup) => {
    const { model, offset } = atCursor(source, setup);
    return completionsAt(model, offset);
  };
  const order = (source: string, first: string, second: string, setup?: Setup): void => {
    const labels = items(source, setup).items.map((i) => i.label);
    expect(labels.indexOf(first), `${first} before ${second}`).toBeGreaterThanOrEqual(0);
    expect(labels.indexOf(first)).toBeLessThan(labels.indexOf(second));
  };
  const decls = 'uniform vec3 uColor;\nuniform float uScale;\nuniform bool uOn;\n';

  it.each([
    ['assignment target type', main('float f; f = $|$'), 'uScale', 'uColor'],
    ['declaration type', main('vec3 v = $|$'), 'uColor', 'uScale'],
    ['argument slot', 'void take(float a, vec3 b) {}\n' + main('take(1.0, $|$'), 'uColor', 'uScale'],
    ['builtin argument slot', main('vec3 v = cross(uColor, $|$'), 'uColor', 'uScale'],
    ['condition wants bool', main('if ($|$'), 'uOn', 'uColor'],
    ['index wants int', 'uniform int uIndex;\n' + main('float a[4]; float b = a[$|$'), 'uIndex', 'uColor'],
    ['return type', 'vec3 f() { return $|$; }\n', 'uColor', 'uScale'],
    ['locals before globals', main('float local = 1.0; float a = $|$'), 'local', 'uScale'],
    ['user symbols before built-ins', main('float a = $|$'), 'uScale', 'sin'],
  ])('ranks by %s', (_name, source, first, second) => {
    order(decls + source, first, second);
  });

  it('inserts functions as snippets with named placeholders', () => {
    const clamp = items(main('float a = cla$|$')).items.find((i) => i.label === 'clamp')!;
    expect(clamp.insertText).toBe('clamp(${1:x}, ${2:minVal}, ${3:maxVal})');
    expect(clamp.isSnippet).toBe(true);
  });

  it('does not add parentheses when they already follow', () => {
    expect(items(main('float a = si$|$(1.0);')).items.find((i) => i.label === 'sin')!.insertText).toBe('sin');
  });

  it('replaces the whole word under the caret', () => {
    const { replaceStart, replaceEnd } = items(main('float a = si$|$ne;'));
    expect(replaceEnd - replaceStart).toBe(4);
  });

  it('marks deprecated built-ins', () => {
    const item = items(main('vec4 a = $|$'), { version: '130' }).items.find((i) => i.label === 'texture2D')!;
    expect(item.deprecated).toBe(true);
  });

  it('lists include paths through the injected lister', () => {
    const { model, offset } = atCursor('#include "li$|$');
    expect(completionsAt(model, offset, { listIncludes: (prefix) => [`${prefix}ghting.glsl`] }).items.map((i) => i.label)).toEqual(['lighting.glsl']);
  });

  it('uses the recency hook', () => {
    const { model, offset } = atCursor(main('float aa = 1.0; float ab = 2.0; float c = a$|$'));
    const labels = completionsAt(model, offset, { recency: (label) => (label === 'ab' ? 1 : 0) }).items.map((i) => i.label);
    expect(labels.indexOf('ab')).toBeLessThan(labels.indexOf('aa'));
  });
});
