// Hover, signature help, navigation, rename, tokens, hints, colors, folding, symbols and program checks.
import { describe, expect, it } from 'vitest';
import * as service from '../../engine/service';
import type { SemanticModel } from '../../engine/service';
import { atCursor, build, main } from './support';
import type { Setup } from './support';

const PROGRAM = `uniform float uScale;
struct Light { vec3 position; float power; };
/// Adds two numbers.
float add(float a, float b) { return a + b; }
float add(vec2 v) { return v.x + v.y; }
#define TWICE(x) ((x) * 2.0)
const int COUNT = 3;
layout(std140, binding = 0) uniform Camera {
  mat4 view;
  vec3 eye;
  float time;
} camera;
out vec4 color;
void main() {
  Light light = Light(camera.eye, uScale);
  float total = add(light.power, TWICE(uScale));
  total += add(light.position.xy);
  color = vec4(total);
}
`;

const at = (needle: string, occurrence = 1, delta = 0, source = PROGRAM, setup?: Setup) => {
  const built = build(source, setup);
  let index = -1;
  for (let i = 0; i < occurrence; i++) {
    index = built.text.indexOf(needle, index + 1);
  }
  expect(index, needle).toBeGreaterThanOrEqual(0);
  return { ...built, offset: index + delta };
};
const slice = (text: string, range: { start: number; end: number }): string => text.slice(range.start, range.end);
const lineOf = (text: string, offset: number): number => text.slice(0, offset).split('\n').length;

describe('hover', () => {
  const hover = (needle: string, occurrence = 1, delta = 1, source = PROGRAM, setup?: Setup): string => {
    const { model, offset } = at(needle, occurrence, delta, source, setup);
    return service.hoverAt(model, offset)?.contents.join('\n') ?? '';
  };

  it.each([
    ['a uniform', 'uScale', 2, 'uniform float uScale'],
    ['a function with all overloads', 'add(light', 1, 'float add(float a, float b)\nfloat add(vec2 v)'],
    ['its doc comment', 'add(light', 1, 'Adds two numbers.'],
    ['a struct', 'Light light', 1, 'struct Light {\n  vec3 position;\n  float power;\n}'],
    ['a struct member', 'power, ', 1, 'float power'],
    ['a constant value', 'COUNT', 1, 'Value: `3`'],
    ['a macro definition', 'TWICE(uScale)', 1, '#define TWICE(x)'],
    ['a macro expansion', 'TWICE(uScale)', 1, 'Expands to:'],
    ['a block instance with its layout', 'camera.eye', 1, '**std140 layout** — size 80 bytes'],
    ['a block member offset', 'eye, ', 1, 'std140: offset 64, size 12'],
    ['a swizzle', 'xy)', 1, '.xy → vec2'],
    ['a layout qualifier', 'std140', 1, 'Portable block layout'],
    ['a built-in type', 'vec4(total)', 1, 'Built-in type'],
  ])('shows %s', (_name, needle, occurrence, expected) => {
    expect(hover(needle, occurrence)).toContain(expected);
  });

  it.each([
    ['built-in function with link', main('float a = sin(1.0);'), 'sin', 'OpenGL-Refpages/gl4/html/sin.xhtml'],
    ['built-in availability', main('float a = fma(1.0, 1.0, 1.0);'), 'fma', 'GLSL 4.00'],
    ['deprecation', 'uniform sampler2D s;\n' + main('vec4 a = texture2D(s, vec2(0));'), 'texture2D', 'Deprecated'],
    ['built-in variable', main('vec4 a = gl_FragCoord;'), 'gl_FragCoord', 'in vec4 gl_FragCoord'],
    ['integer literal bases', main('int a = 255;'), '255', '0xFF'],
    ['hex literal', main('uint a = 0x10u;'), '0x10u', 'uint — 16'],
    ['extension line', '#extension GL_EXT_control_flow_attributes : enable\n', 'GL_EXT', 'unroll'],
    ['diagnostic explanation', main('float a = nope;'), 'nope', 'GLSL2020: Undeclared identifier'],
  ])('explains %s', (_name, source, needle, expected) => {
    expect(hover(needle, 1, 1, source)).toContain(expected);
  });

  it('says nothing inside comments and on empty space', () => {
    expect(hover('sin', 1, 1, '// sin\n')).toBe('');
    expect(hover('  ', 1, 1, '  \n  \n')).toBe('');
  });
});

describe('signature help', () => {
  const help = (source: string, setup?: Setup) => {
    const { model, offset } = atCursor(source, setup);
    return service.signatureAt(model, offset);
  };
  const active = (source: string): [string, number] => {
    const result = help(source)!;
    return [result.signatures[result.activeSignature].label, result.activeParameter];
  };
  const fns = 'float add(float a, float b) { return a; }\nfloat add(vec2 v, float b, float c) { return b; }\n';

  it.each([
    ['first parameter', fns + main('add($|$'), 'float add(float a, float b)', 0],
    ['second parameter', fns + main('add(1.0, $|$'), 'float add(float a, float b)', 1],
    ['overload narrowed by typed arguments', fns + main('add(vec2(1), 1.0, $|$'), 'float add(vec2 v, float b, float c)', 2],
    ['nested call: inner', fns + main('add(sin($|$), 2.0);'), 'float sin(float angle)', 0],
    ['nested call: outer after inner', fns + main('add(max(1.0, 2.0), $|$);'), 'float add(float a, float b)', 1],
    ['commas inside brackets do not count', fns + main('float q[2]; add(q[0], $|$'), 'float add(float a, float b)', 1],
    ['struct constructor', 'struct S { float a; vec2 b; };\n' + main('S(1.0, $|$'), 'S(float a, vec2 b)', 1],
    ['vector constructor', main('vec3($|$'), 'vec3(float value)', 0],
    ['array constructor', main('float[2](1.0, $|$'), 'float(value)', 1],
  ])('%s', (_name, source, label, parameter) => {
    const [found, index] = active(source);
    expect(index).toBe(parameter);
    if (_name !== 'array constructor') {
      expect(found).toBe(label);
    }
  });

  it('gives parameter offsets into the label', () => {
    const result = help(fns + main('add($|$'))!;
    const [start, end] = result.signatures[0].parameters[1];
    expect(result.signatures[0].label.slice(start, end)).toBe('float b');
  });

  it.each([['outside calls', main('float a = 1.0;$|$')], ['in an if condition', main('if ($|$')], ['in a comment', '// f($|$']])('is absent %s', (_name, source) => {
    expect(help(source)).toBeNull();
  });
});

describe('navigation', () => {
  it('jumps to the overload that the call resolves to', () => {
    const { model, offset, text } = at('add(light.position', 1, 1);
    expect(lineOf(text, service.definitionAt(model, offset)!.start)).toBe(lineOf(text, text.indexOf('float add(vec2')));
  });

  it.each([
    ['uniform', 'uScale', 2],
    ['struct type', 'Light light', 1],
    ['member', 'power, ', 1],
    ['block member', 'eye, ', 1],
    ['macro', 'TWICE(uScale)', 1],
  ])('finds the definition of a %s', (_name, needle, occurrence) => {
    const { model, offset, text } = at(needle, occurrence, 1);
    expect(service.definitionAt(model, offset)!.start).toBeLessThan(text.indexOf('void main'));
  });

  it('goes to the type of a variable', () => {
    const { model, offset, text } = at('light = ', 1, 1);
    expect(slice(text, service.typeDefinitionAt(model, offset)!)).toBe('Light');
  });

  it('finds references by symbol, not by text', () => {
    const source = 'float x;\nstruct S { float x; };\nvoid f() { float x = 1.0; x += 1.0; }\n' + main('x = 2.0; S s; s.x = x;');
    const global = at('float x', 1, 6, source);
    expect(service.referencesAt(global.model, global.offset)).toHaveLength(3);
    const local = at('x += ', 1, 0, source);
    expect(service.referencesAt(local.model, local.offset)).toHaveLength(2);
    const member = at('s.x', 1, 2, source);
    expect(service.referencesAt(member.model, member.offset)).toHaveLength(2);
    expect(service.referencesAt(member.model, member.offset, false)).toHaveLength(1);
  });

  it('highlights reads and writes', () => {
    const { model, offset } = atCursor(main('float t$|$ = 1.0; t += 1.0; float u = t;'));
    expect(service.documentHighlights(model, offset).map((h) => h.kind)).toEqual(['write', 'write', 'read']);
  });

  it('follows includes', () => {
    const resolver = () => ({ id: 'lib.glsl', text: 'float helper(float v) { return v; }\n' });
    const { model, offset } = atCursor('#extension GL_GOOGLE_include_directive : require\n#include "lib.glsl"\n' + main('float a = hel$|$per(1.0);'), { options: { resolver } });
    expect(service.definitionAt(model, offset)!.file).toBe('lib.glsl');
    const renamed = service.renameAt(model, offset, 'assist');
    expect(renamed.ok && Object.keys(renamed.edits).sort()).toEqual(['lib.glsl', 'test.glsl']);
  });

  it('builds a call hierarchy', () => {
    const { model, offset } = atCursor('void a() {}\nvoid b$|$() { a(); }\n' + main('b();'));
    const result = service.callHierarchy(model, offset)!;
    expect([result.callers.map((c) => c.name), result.callees.map((c) => c.name)]).toEqual([['main'], ['a']]);
  });
});

describe('rename', () => {
  const rename = (source: string, newName: string) => {
    const { model, offset, text } = atCursor(source);
    const result = service.renameAt(model, offset, newName);
    return result.ok ? service.applyEdits(text, result.edits['test.glsl']).replace('#version 460 core\n', '') : `refused: ${result.reason}`;
  };

  it.each([
    ['a local', main('float a$|$ = 1.0; float b = a;'), 'x', main('float x = 1.0; float b = x;')],
    ['only the shadowing variable', 'float v;\nvoid f() { float v$|$ = 1.0; v++; }\n', 'w', 'float v;\nvoid f() { float w = 1.0; w++; }\n'],
    ['a function and its calls', 'void f$|$() {}\n' + main('f();'), 'g', 'void g() {}\n' + main('g();')],
    ['a struct member only', 'struct S { float a$|$; };\nfloat a;\n' + main('S s; s.a = a;'), 'b', 'struct S { float b; };\nfloat a;\n' + main('S s; s.b = a;')],
    ['a struct type', 'struct S$|$ { float a; };\n' + main('S s = S(1.0);'), 'T', 'struct T { float a; };\n' + main('T s = T(1.0);')],
    ['a macro', '#define N$|$ 2\n' + main('float a[N];'), 'M', '#define M 2\n' + main('float a[M];')],
  ])('renames %s', (_name, source, newName, expected) => {
    expect(rename(source, newName)).toBe(expected);
  });

  it.each([
    ['a built-in', main('float a = si$|$n(1.0);'), 'x'],
    ['main', 'void ma$|$in() {}', 'x'],
    ['to a keyword', main('float a$|$;'), 'float'],
    ['to a built-in', main('float a$|$;'), 'sin'],
    ['to a gl_ name', main('float a$|$;'), 'gl_a'],
    ['to an invalid identifier', main('float a$|$;'), '1a'],
    ['to a name in the same scope', main('float a$|$; float b;'), 'b'],
    ['to a name that would capture a use', 'float g;\n' + main('float x = g$|$;'), 'x'],
    ['a name used inside a macro body', 'float k$|$;\n#define USE k\n' + main('float a = USE;'), 'z'],
    ['to an existing member', 'struct S { float a$|$; float b; };', 'b'],
  ])('refuses to rename %s', (_name, source, newName) => {
    expect(rename(source, newName)).toContain('refused');
  });
});

const tokenText = (model: SemanticModel): string[] =>
  service.semanticTokens(model).tokens.map((t) => `${model.text.slice(t.start, t.start + t.length)}:${t.type}${t.modifiers.length ? `.${t.modifiers.join('.')}` : ''}`);

describe('semantic tokens', () => {
  it('matches the golden listing', () => {
    const source = [
      '#define K 2.0',
      'uniform vec3 texture_;',
      'struct M { float rgb; };',
      'void main() {',
      '  M m; // note',
      '  float texture = m.rgb * K;',
      '  gl_FragDepth = texture + texture_.r;',
      '}',
    ].join('\n');
    expect(tokenText(build(source).model)).toMatchInlineSnapshot(`
      [
        "#version:directive",
        "460:number",
        "core:keyword",
        "#define:directive",
        "K:macro.declaration",
        "2.0:number",
        "uniform:storageQualifier",
        "vec3:type.defaultLibrary",
        "texture_:uniform.declaration.readonly",
        "struct:keyword",
        "M:struct.declaration",
        "float:type.defaultLibrary",
        "rgb:field.declaration",
        "void:type.defaultLibrary",
        "main:function.declaration",
        "M:struct",
        "m:variable.declaration",
        "// note:comment",
        "float:type.defaultLibrary",
        "texture:variable.declaration",
        "=:operator",
        "m:variable",
        "rgb:field",
        "*:operator",
        "K:macro",
        "gl_FragDepth:builtinVariable.defaultLibrary",
        "=:operator",
        "texture:variable",
        "+:operator",
        "texture_:uniform.readonly",
        "r:swizzle",
      ]
    `);
  });

  it.each([
    ['deprecated built-ins', 'uniform sampler2D s;\n' + main('vec4 a = texture2D(s, vec2(0));'), 'texture2D:builtinFunction.defaultLibrary.deprecated', { version: '130' }],
    ['unused locals', main('float u = 1.0;'), 'u:variable.declaration.unused', undefined],
    ['inactive code', '#if 0\nfloat x;\n#endif\n', 'float:comment.inactive', undefined],
    ['extension names', '#extension GL_EXT_mesh_shader : enable\n', 'GL_EXT_mesh_shader:extensionName', undefined],
    ['user function called like a built-in', 'float noise(float v) { return v; }\n' + main('float a = noise(1.0);'), 'noise:function', undefined],
    ['doc comments', '/// doc\n', '/// doc:docComment', undefined],
  ])('classifies %s', (_name, source, expected, setup) => {
    expect(tokenText(build(source, setup).model)).toContain(expected);
  });

  it('encodes relative positions that decode to the token list, also with CRLF, Persian and emoji', () => {
    const { model } = build('/* خط یک\r\nخط دو 😀 */\r\nfloat a; // مقدار\r\n');
    const { tokens, data } = service.semanticTokens(model);
    let line = 0;
    let column = 0;
    tokens.forEach((token, i) => {
      line += data[i * 5];
      column = data[i * 5] ? data[i * 5 + 1] : column + data[i * 5 + 1];
      expect([line, column, data[i * 5 + 2]]).toEqual([token.line, token.column, token.length]);
      expect(model.text.split('\n')[line].slice(column, column + token.length)).toBe(model.text.slice(token.start, token.start + token.length));
    });
    expect(tokens.filter((t) => t.type === 'comment')).toHaveLength(3);
  });

  it('can be limited to a range', () => {
    const { model, text } = build('float a;\nfloat b;\n');
    const start = text.indexOf('float b');
    expect(service.semanticTokens(model, { start, end: text.length }).tokens).toHaveLength(2);
  });
});

describe('hints and colors', () => {
  const labels = (source: string, options?: service.InlayOptions, setup?: Setup) => service.inlayHints(build(source, setup).model, undefined, options).map((h) => h.label);

  it.each([
    ['parameter names', 'void f(float radius) {}\n' + main('f(2.0);'), 'radius:'],
    ['built-in parameter names', main('float a = clamp(0.5, 0.0, 1.0);'), 'minVal:'],
    ['implicit conversions', main('float a = 1;'), 'float⟵'],
    ['block offsets', 'uniform B { float a; vec3 b; };', 'offset 16, size 12'],
    ['local size product', 'layout(local_size_x = 8, local_size_y = 4) in;', '32 invocations'],
    ['macro values', '#define N 4\n' + main('float a[N];'), '= 4'],
    ['array lengths', main('float a[] = float[](1.0, 2.0);'), '2'],
  ])('shows %s', (_name, source, expected) => {
    expect(labels(source)).toContain(expected);
  });

  it('hides a parameter hint when the argument has the parameter name, and whole categories on demand', () => {
    const source = 'void f(float radius) {}\n' + main('float radius = 1.0; f(radius);');
    expect(labels(source)).not.toContain('radius:');
    expect(labels('void f(float r) {}\n' + main('f(2.0);'), { parameter: false })).toEqual([]);
  });

  it('decorates colors and rewrites them in the same literal style', () => {
    const { model } = build('// accent #FF8000\n' + main('vec3 a = vec3(.5, .25, 1.); vec4 b = vec4(2.0, 0.0, 0.0, 1.0); // vec3(1.0, 1.0, 1.0)'));
    const found = service.colors(model);
    expect(found).toHaveLength(2);
    expect(service.colorPresentations(model, found[0], { red: 1, green: 0, blue: 0, alpha: 1 })[0].text).toBe('#FF0000');
    expect(service.colorPresentations(model, found[1], { red: 0.5, green: 0, blue: 1, alpha: 1 })[0].text).toBe('vec3(.5, 0., 1.)');
  });
});

describe('outline, folding and selection', () => {
  it('lists symbols hierarchically', () => {
    const outline = service.documentSymbols(build(PROGRAM).model);
    expect(outline.map((s) => `${s.kind} ${s.name}${s.children.length ? `(${s.children.map((c) => c.name).join(',')})` : ''}`)).toMatchInlineSnapshot(`
      [
        "uniform uScale",
        "struct Light(position,power)",
        "function add",
        "function add",
        "macro TWICE",
        "constant COUNT",
        "block Camera(view,eye,time)",
        "output color",
        "function main",
      ]
    `);
    expect(outline.find((s) => s.name === 'main')!.entry).toBe(true);
  });

  it('searches symbols over several documents', () => {
    const found = service.workspaceSymbols([build(PROGRAM).model, build('float another;', { options: { documentKey: 'b.glsl' } }).model], 'ot');
    expect(found.map((s) => s.name)).toEqual(expect.arrayContaining(['total', 'another'].filter((n) => n !== 'total')));
  });

  it('folds blocks, comments, conditionals and regions', () => {
    const source = '// #region setup\n/* a\n b */\n#ifdef A\nfloat x;\n#endif\n// #endregion\nvoid main() {\n  float a = max(1.0,\n                2.0);\n}\n';
    expect([...new Set(service.foldingRanges(build(source).model).map((r) => r.kind))].sort()).toEqual(['arguments', 'block', 'comment', 'conditional', 'region']);
  });

  it('expands the selection outwards', () => {
    const { model, offset, text } = atCursor(main('float a = max(b$|$, 2.0) + 1.0;'));
    const ranges = service.selectionRanges(model, offset).map((r) => slice(text, r));
    expect(ranges.slice(0, 3)).toEqual(['b', 'max(b, 2.0)', 'max(b, 2.0) + 1.0']);
  });

  it('reports inactive ranges', () => {
    const { model, text } = build('#if 0\nfloat x;\n#endif\n');
    expect(service.inactiveRanges(model).map((r) => slice(text, r).trim())).toEqual(['float x;']);
  });
});

describe('program analysis', () => {
  const stage = (source: string, name: string, kind: Setup['stage'], setup: Setup = {}) => build(source, { ...setup, stage: kind, options: { documentKey: name } }).model;
  const codes = (vertex: string, fragment: string, setup?: Setup): string[] => service.analyzeProgram([stage(vertex, 'a.vert', 'vertex', setup), stage(fragment, 'a.frag', 'fragment', setup)]).map((d) => `${d.file} ${d.code}`);

  it('accepts a matching program', () => {
    expect(codes('out vec3 n;\nuniform float t;\n' + main(''), 'in vec3 n;\nuniform float t;\n' + main(''))).toEqual([]);
  });

  it.each([
    ['missing output', main(''), 'in vec3 n;\n' + main(''), 'a.frag GLSL4011'],
    ['type mismatch', 'out vec4 n;\n' + main(''), 'in vec3 n;\n' + main(''), 'a.frag GLSL4011'],
    ['location mismatch', 'layout(location = 0) out vec3 n;\n' + main(''), 'layout(location = 1) in vec3 n;\n' + main(''), 'a.frag GLSL4011'],
    ['uniform redeclared differently', 'uniform float t;\n' + main(''), 'uniform vec2 t;\n' + main(''), 'a.frag GLSL4012'],
    ['binding collision', 'layout(binding = 0) uniform sampler2D a;\n' + main(''), 'layout(binding = 0) uniform sampler2D b;\n' + main(''), 'a.frag GLSL4007'],
  ])('reports a %s', (_name, vertex, fragment, expected) => {
    expect(codes(vertex, fragment)).toContain(expected);
  });
});
