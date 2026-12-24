import { describe, expect, it } from 'vitest';
import { analyze, findNodeAt, parse, printAst, printProgram, structure, walk } from '../engine';
import type { Expression, Node, TranslationUnit } from '../engine';
import { analyzeSemantics } from '../engine/service';
import { errorsOf } from './helpers';

const HEADER = '#version 460\n#extension GL_EXT_ray_tracing : enable\n#extension GL_EXT_nonuniform_qualifier : enable\n#extension GL_EXT_demote_to_helper_invocation : enable\n#extension GL_EXT_terminate_invocation : enable\n#extension GL_EXT_mesh_shader : enable\n#extension GL_EXT_shader_explicit_arithmetic_types : enable\n';

function parseOk(code: string): TranslationUnit {
  const result = parse(`${HEADER}${code}\n`);
  expect(errorsOf(result).map((d) => `${d.code} ${d.message}`), code).toEqual([]);
  return result.ast;
}

function firstStatementExpression(code: string): Expression {
  const unit = parseOk(`void main() { ${code}; }`);
  const definition = unit.declarations[0];
  if (definition.kind !== 'FunctionDefinition') {
    throw new Error('expected a function');
  }
  const statement = definition.body.statements[0];
  if (statement.kind !== 'ExpressionStatement') {
    throw new Error(`expected an expression statement, got ${statement.kind}`);
  }
  return statement.expression;
}

/** Fully parenthesised form that makes precedence and associativity visible. */
function shape(node: Node): string {
  switch (node.kind) {
    case 'BinaryExpression':
    case 'AssignmentExpression':
      return `(${shape(node.left)} ${node.operator} ${shape(node.right)})`;
    case 'UnaryExpression':
      return node.prefix ? `(${node.operator}${shape(node.operand)})` : `(${shape(node.operand)}${node.operator})`;
    case 'ConditionalExpression':
      return `(${shape(node.test)} ? ${shape(node.consequent)} : ${shape(node.alternate)})`;
    case 'SequenceExpression':
      return `(${node.expressions.map(shape).join(' , ')})`;
    case 'ParenExpression':
      return shape(node.expression);
    case 'CallExpression':
      return `${shape(node.callee)}(${node.args.map(shape).join(',')})`;
    case 'MemberExpression':
      return `${shape(node.object)}.${node.property.name}`;
    case 'IndexExpression':
      return `${shape(node.object)}[${shape(node.index)}]`;
    case 'Identifier':
      return node.name;
    case 'Literal':
      return node.raw;
    case 'TypeSpecifier':
      return printAst(node);
    default:
      return node.kind;
  }
}

describe('expression precedence and associativity', () => {
  const ROWS: Array<[string, string]> = [
    ['a + b * c', '(a + (b * c))'],
    ['a * b + c', '((a * b) + c)'],
    ['a - b - c', '((a - b) - c)'],
    ['a / b * c', '((a / b) * c)'],
    ['a % b + c', '((a % b) + c)'],
    ['a << b + c', '(a << (b + c))'],
    ['a < b << c', '(a < (b << c))'],
    ['a == b < c', '(a == (b < c))'],
    ['a & b == c', '(a & (b == c))'],
    ['a ^ b & c', '(a ^ (b & c))'],
    ['a | b ^ c', '(a | (b ^ c))'],
    ['a && b | c', '(a && (b | c))'],
    ['a ^^ b && c', '(a ^^ (b && c))'],
    ['a || b ^^ c', '(a || (b ^^ c))'],
    ['a || b && c', '(a || (b && c))'],
    ['a = b = c', '(a = (b = c))'],
    ['a += b *= c', '(a += (b *= c))'],
    ['a = b ? c : d', '(a = (b ? c : d))'],
    ['a ? b : c ? d : e', '(a ? b : (c ? d : e))'],
    ['a ? b , c : d', '(a ? (b , c) : d)'],
    ['a = 1, b = 2', '((a = 1) , (b = 2))'],
    ['-a * b', '((-a) * b)'],
    ['!a && b', '((!a) && b)'],
    ['~a & b', '((~a) & b)'],
    ['- -a', '(-(-a))'],
    ['++a + b', '((++a) + b)'],
    ['a++ + b', '((a++) + b)'],
    ['a-- - --b', '((a--) - (--b))'],
    ['a.b.c', 'a.b.c'],
    ['a[1][2]', 'a[1][2]'],
    ['a.b[1].c', 'a.b[1].c'],
    ['-a.b', '(-a.b)'],
    ['f(a, b + c)', 'f(a,(b + c))'],
    ['f(a)(b)', 'f(a)(b)'],
    ['a.length()', 'a.length()'],
    ['v.xyz.length()', 'v.xyz.length()'],
    ['vec3(1.0) * 2.0', '(vec3(1.0) * 2.0)'],
    ['float[2](1.0, 2.0)[1]', 'float[2](1.0,2.0)[1]'],
    ['mat4(1.0)[2].w', 'mat4(1.0)[2].w'],
    ['(a + b) * c', '((a + b) * c)'],
    ['a > b == c < d', '((a > b) == (c < d))'],
    ['a >> 2 >> 1', '((a >> 2) >> 1)'],
    ['a <<= b >>= c', '(a <<= (b >>= c))'],
  ];
  it.each(ROWS)('%s', (source, expected) => {
    expect(shape(firstStatementExpression(source))).toBe(expected);
  });
});

describe('grammar constructs', () => {
  const GLOBALS: string[] = [
    'float a;',
    'float a, b, c;',
    'float a = 1.0, b[2] = float[](1.0, 2.0);',
    'const float PI = 3.14159;',
    'const int N = 4, M = N * 2;',
    'float[3] a = float[](1.0, 2.0, 3.0);',
    'float[3] a, b;',
    'float a[3][2];',
    'float[2][3] a;',
    'float a[] = float[](1.0);',
    'vec3 v = vec3(1.0, 2.0, 3.0);',
    'mat4 m = mat4(1.0);',
    'mat2x3 m;',
    'dvec4 d;',
    'uvec3 u = uvec3(1u);',
    'bool flag = true;',
    'int i = 0x1F + 017 + 7;',
    'uniform float u;',
    'uniform sampler2D tex;',
    'uniform sampler2DArrayShadow shadow;',
    'in vec3 pos;',
    'out vec4 color;',
    'attribute vec3 a;',
    'varying vec2 uv;',
    'flat in int id;',
    'smooth centroid in vec2 uv;',
    'noperspective sample in float depth;',
    'patch out vec4 perPatch;',
    'invariant out vec4 color;',
    'precise out vec4 color;',
    'highp float h;',
    'precision highp float;',
    'precision mediump sampler2D;',
    'coherent volatile restrict readonly writeonly buffer B { float x; };',
    'shared float cache[64];',
    'layout(location = 0) in vec3 pos;',
    'layout(location = 0, component = 1) in float x;',
    'layout(std140, binding = 2) uniform Block { mat4 m; vec4 v[4]; } block;',
    'layout(std430, binding = 0) buffer Ssbo { uint count; vec4 data[]; };',
    'layout(local_size_x = 8, local_size_y = 8, local_size_z = 1) in;',
    'layout(local_size_x = 8) in;',
    'layout(early_fragment_tests) in;',
    'layout(triangles) in;',
    'layout(triangle_strip, max_vertices = 3) out;',
    'layout(vertices = 3) out;',
    'layout(rgba32f, binding = 0) uniform image2D img;',
    'layout(binding = 0, offset = 4) uniform atomic_uint counter;',
    'layout(push_constant) uniform Push { mat4 m; } pc;',
    'layout(set = 0, binding = 1) uniform texture2D t;',
    'layout(constant_id = 0) const int SIZE = 8;',
    'layout(constant_id = 1) const bool FLAG = true;',
    'layout(location = 0) rayPayloadEXT vec3 payload;',
    'layout(location = 0) rayPayloadInEXT vec3 payloadIn;',
    'hitAttributeEXT vec2 attribs;',
    'layout(location = 0) callableDataEXT vec4 data;',
    'layout(set = 0, binding = 0) uniform accelerationStructureEXT tlas;',
    'layout(set = 0, binding = 0) uniform sampler2D textures[];',
    'struct S { float a; };',
    'struct S { float a; vec3 b[2]; } s;',
    'struct S { float a; } s1, s2[2];',
    'struct Outer { struct Inner { float x; } inner; float y; };',
    'struct { float a; } anonymous;',
    'struct S { highp float a; lowp vec2 b; };',
    'uniform Block { float a; float b; };',
    'uniform Block { float a; } inst[3];',
    'in Vertex { vec3 n; flat int id; } vIn[];',
    'out gl_PerVertex { vec4 gl_Position; };',
    'invariant gl_Position;',
    'invariant gl_Position, gl_PointSize;',
    'float f(float x);',
    'float f(float);',
    'float f(float x, out float y, inout vec3 z, in int w);',
    'void f(void);',
    'void f();',
    'void f(const in float x);',
    'void f(float x[3]);',
    'void f(float[3] x);',
    'highp float f(lowp float x);',
    'float f(float x) { return x * 2.0; }',
    'void main() {}',
    'vec3[2] f() { return vec3[2](vec3(0.0), vec3(1.0)); }',
    'precise float f(precise float x) { return x; }',
    'subroutine vec4 Fn(float x);',
    'subroutine uniform Fn pick;',
    'subroutine(Fn) vec4 impl(float x) { return vec4(x); }',
    'subroutine(A, B) vec4 impl2(float x) { return vec4(x); }',
    'const float table[3] = { 1.0, 2.0, 3.0 };',
    'const vec2 pts[2] = { vec2(0.0), vec2(1.0), };',
    'struct P { vec2 a; }; const P p = { vec2(1.0) };',
    'layout(buffer_reference, std430) buffer Ref { float v; };',
    'layout(buffer_reference) buffer Fwd;',
    'taskPayloadSharedEXT float shared_data;',
    'float16_t half_value;',
    'f16vec3 half_vec;',
    'int8_t byte_value;',
    ';',
    'float a; ; float b;',
  ];
  it.each(GLOBALS.map((code, index) => [index, code]))('global #%i: %s', (_index, code) => {
    parseOk(String(code));
  });

  const STATEMENTS: string[] = [
    'float a;',
    'float a = 1.0, b = a;',
    'const float k = 2.0;',
    'a = b;',
    'a;',
    ';',
    '{ float a; { float b; } }',
    'if (a) b = 1;',
    'if (a) b = 1; else b = 2;',
    'if (a) { b = 1; } else if (c) { b = 2; } else { b = 3; }',
    'for (int i = 0; i < 4; ++i) a += i;',
    'for (int i = 0, j = 4; i < j; i++, j--) {}',
    'for (;;) { break; }',
    'for (i = 0; ; ) { continue; }',
    'for (float x = 0.0; x < 1.0; x += 0.1) {}',
    'while (a < 3) a++;',
    'while (bool done = check()) { done = false; }',
    'do { a++; } while (a < 3);',
    'do a++; while (a < 3);',
    'switch (a) { case 0: b = 1; break; case 1: case 2: b = 2; break; default: b = 3; }',
    'switch (a) { default: break; }',
    'return;',
    'return a + 1;',
    'discard;',
    'break;',
    'continue;',
    'demote;',
    'terminateInvocation;',
    'terminateRayEXT;',
    'ignoreIntersectionEXT;',
    'S s;',
    'S s = S(1.0);',
    'S[2] arr;',
    'S arr[2] = S[2](S(1.0), S(2.0));',
    'float[2] arr = float[](1.0, 2.0);',
    'precision highp float;',
    'vec3 v = vec3(1.0);\n  v.xy = v.yx;\n  v[0] = 1.0;',
    'float len = arr.length();',
    'a ? b : c;',
    'a * b;',
    'nonuniformEXT(i);',
    'float x = tex[nonuniformEXT(i)].x;',
    'uint64_t big = 1ul;',
    'f16vec2 h = f16vec2(1.0hf);',
    'int i = int(2.5) + int(1.0e1);',
    'mat3 m = mat3(vec3(1), vec3(2), vec3(3));',
    'bool b = !(a && b) || c ^^ d;',
    'a <<= 2; a >>= 1; a &= 3; a |= 4; a ^= 5; a %= 6;',
    'if (a) if (b) x = 1; else x = 2;',
    'float f = 1.;',
    'float g = .5e-3;',
    'for (int i = 0; i < 3; i++) for (int j = 0; j < 3; j++) sum += i * j;',
  ];
  it.each(STATEMENTS.map((code, index) => [index, code]))('statement #%i: %s', (_index, code) => {
    parseOk(`struct S { float a; };\nvoid main() {\n  ${String(code)}\n}`);
  });

  it('keeps struct names as types: declaration vs. expression', () => {
    const unit = parseOk('struct S { float a; };\nvoid main() { S s; s.a * 2.0; a * b; }');
    const main = unit.declarations[1];
    expect(main.kind).toBe('FunctionDefinition');
    if (main.kind === 'FunctionDefinition') {
      expect(main.body.statements.map((statement) => statement.kind)).toEqual(['DeclarationStatement', 'ExpressionStatement', 'ExpressionStatement']);
    }
  });

  it('treats `Unknown name;` as a declaration with an unknown type', () => {
    const unit = parse('#version 450\nvoid main() { Unknown thing; }\n').ast;
    const main = unit.declarations[0];
    if (main.kind === 'FunctionDefinition') {
      expect(main.body.statements[0].kind).toBe('DeclarationStatement');
    }
  });

  it('builds the expected tree for qualifiers, layouts and arrays', () => {
    const unit = parseOk('layout(location = 2, component = 1) flat in highp float[2] values;');
    const declaration = unit.declarations[0];
    expect(declaration.kind).toBe('VariableDeclaration');
    if (declaration.kind === 'VariableDeclaration') {
      expect(declaration.qualifiers.map((q) => (q.kind === 'Qualifier' ? q.name : 'layout'))).toEqual(['layout', 'flat', 'in', 'highp']);
      const layout = declaration.qualifiers[0];
      expect(layout.kind === 'LayoutQualifier' && layout.ids.map((id) => id.name)).toEqual(['location', 'component']);
      expect(declaration.typeSpec?.name).toBe('float');
      expect(declaration.typeSpec?.arraySizes).toHaveLength(1);
      expect(declaration.declarators[0].name.name).toBe('values');
    }
  });

  it('builds interface blocks with instance arrays and unnamed blocks', () => {
    const unit = parseOk('layout(std140) uniform Camera { mat4 view; } cams[2];\nbuffer Data { float x[]; };');
    const [camera, data] = unit.declarations;
    expect(camera.kind === 'InterfaceBlock' && camera.instance?.name.name).toBe('cams');
    expect(camera.kind === 'InterfaceBlock' && camera.instance?.arraySizes).toHaveLength(1);
    expect(data.kind === 'InterfaceBlock' && data.instance).toBeNull();
  });

  it('distinguishes prototypes from definitions', () => {
    const unit = parseOk('float f(float x);\nfloat f(float x) { return x; }');
    expect(unit.declarations.map((d) => d.kind)).toEqual(['FunctionPrototype', 'FunctionDefinition']);
  });

  it('parses constructors as calls with a type callee', () => {
    const expression = firstStatementExpression('float[2](1.0, 2.0)');
    expect(expression.kind === 'CallExpression' && expression.isConstructor).toBe(true);
    expect(expression.kind === 'CallExpression' && expression.callee.kind).toBe('TypeSpecifier');
  });

  it('parses literal types', () => {
    const types = ['1', '1u', '1l', '1ul', '1.0', '1.0lf', '1.0hf', 'true'].map((text) => {
      const expression = firstStatementExpression(text);
      return expression.kind === 'Literal' ? expression.literalType : expression.kind;
    });
    expect(types).toEqual(['int', 'uint', 'int64', 'uint64', 'float', 'double', 'float16', 'bool']);
  });
});

describe('AST printer round trip', () => {
  const SAMPLES = [
    'float a = (1.0 + 2.0) * 3.0;',
    'layout(std140, binding = 1) uniform U { vec4 v[2]; } u;',
    'struct S { float a; vec2 b[3]; } s;',
    'void main() { for (int i = 0; i < 3; ++i) { if (i == 1) continue; else break; } }',
    'void main() { int x = 1; switch (x) { case 1: x = 2; break; default: x = 0; } }',
    'void main() { float a = b ? c : d; a -= - -b; a = a++ + ++a; }',
    'void main() { do { x++; } while (x < 2); while (x > 0) x--; }',
    'const float t[2] = { 1.0, 2.0 };',
    'subroutine void Fn(); subroutine uniform Fn pick;',
    'void main() { vec3 v = vec3(1.0).zyx; float l = v.length(); }',
  ];
  it.each(SAMPLES)('%s', (code) => {
    const first = parse(`${HEADER}${code}\n`);
    const printed = printProgram(first.ast);
    const second = parse(printed, { target: { version: 460, profile: 'core', extensions: first.target.extensions } });
    expect(errorsOf(second)).toEqual([]);
    expect(structure(second.ast)).toBe(structure(first.ast));
  });
});

describe('error recovery', () => {
  const SURVIVOR = '\nvoid survivor() { int ok = 1; }\n';
  const BROKEN: Array<[string, string]> = [
    ['missing semicolon', 'void a() {\n  float x = 1.0\n}'],
    ['unterminated call', 'void a() {\n  foo(1,\n}'],
    ['dangling dot', 'void a() {\n  vec3 c = b.\n}'],
    ['missing paren', 'void a() {\n  if (x {\n  }\n}'],
    ['half layout', 'layout(location = ) in vec3 p;'],
    ['unclosed layout', 'layout(location = 0 in vec3 p;'],
    ['stray hash', 'void a() { int x = 1 # 2; }'],
    ['stray closing paren', 'void a() { f(1)); }'],
    ['garbage at global scope', '42 + ; float y;'],
    ['missing type', 'const = 1.0;'],
    ['bad parameter list', 'void a(float , ) {}'],
    ['missing name', 'float = 3;'],
    ['bad array', 'float a[;'],
    ['empty index', 'void a() { b[]; }'],
    ['else without if', 'void a() { else {} }'],
    ['for header garbage', 'void a() { for (int i = 0; i <; ++i) {} }'],
    ['assignment to a type', 'void a() { float = 2; }'],
    ['two operators', 'void a() { x = 1 + * 2; }'],
    ['unexpected operator', 'void a() { x = * 3; }'],
    ['broken struct', 'struct S { float; };'],
    ['broken block', 'uniform B { float a } b;'],
    ['incomplete initializer', 'float a[2] = { 1.0, ;'],
    ['do without while', 'void a() { do { } ; }'],
    ['bad character', 'void a() { x = 1 @ 2; }'],
    ['unterminated comment inside code', 'void a() { /* oops }\n'],
  ];
  it.each(BROKEN)('%s', (_name, code) => {
    const source = code.endsWith('\n') && code.includes('/*') ? `${HEADER}${code}` : `${HEADER}${code}${SURVIVOR}`;
    const result = analyze(source);
    expect(result.diagnostics.some((d) => d.severity === 'error')).toBe(true);
    for (const diagnostic of result.diagnostics) {
      if (diagnostic.fileId === 0) {
        // Precise ranges: never the whole file, never inverted.
        expect(diagnostic.range.end).toBeGreaterThanOrEqual(diagnostic.range.start);
        expect(diagnostic.range.end - diagnostic.range.start).toBeLessThan(40);
      }
    }
    if (!code.includes('/*')) {
      const names = result.ast.declarations.map((declaration) => (declaration.kind === 'FunctionDefinition' ? declaration.prototype.name.name : ''));
      expect(names, 'the valid rest of the file must survive').toContain('survivor');
    }
  });

  it('keeps the declarations before a missing closing brace', () => {
    const result = analyze(`${HEADER}void a() { int x = 1;\nvoid b() {}\n`);
    expect(result.diagnostics.some((d) => d.code === 'GLSL1003')).toBe(true);
    expect(result.ast.declarations.length).toBeGreaterThanOrEqual(1);
  });

  it('keeps a usable member expression while typing `a.`', () => {
    const source = `${HEADER}struct S { float x; };\nvoid a() {\n  S s;\n  float f = s.\n  float g = 1.0;\n}\n`;
    const result = analyze(source);
    const offset = source.indexOf('s.\n') + 2;
    const node = findNodeAt(result.ast, offset);
    expect(node?.kind === 'Identifier' || node?.kind === 'MemberExpression').toBe(true);
    let sawG = false;
    walk(result.ast, (n) => {
      if (n.kind === 'Declarator' && n.name.name === 'g') {
        sawG = true;
      }
    });
    expect(sawG).toBe(true);
  });

  it('survives pathological nesting without a stack overflow', () => {
    for (const bracket of ['(', '{', '[', '-', '!']) {
      const source = `${HEADER}void a() { x = ${bracket.repeat(20000)}1; }\n`;
      expect(() => analyze(source)).not.toThrow();
    }
  });

  // Each of these overflowed: unguarded recursion in the parser (assignment, array sizes) or an AST far deeper than
  // MAX_DEPTH, which the recursive binder/checker then walked.
  it.each([
    ['assignment chain', `x = ${'a = '.repeat(20000)}1;`],
    ['nested array sizes', `x = ${'float['.repeat(20000)}1;`],
    ['index chain', `x = a${'[0]'.repeat(20000)};`],
    ['member chain', `x = a${'.b'.repeat(20000)};`],
    ['increment chain', `x = a${'++'.repeat(20000)};`],
    ['chains compounded by nesting', `x = ${'('.repeat(100)}a${`${'[0]'.repeat(2000)})`.repeat(100)};`],
    ['many array dimensions', `float b${'[1]'.repeat(20000)}; x = b;`],
  ])('survives a deep %s in the semantic layer', (_name, body) => {
    const source = `${HEADER}void a() { ${body} }\n`;
    expect(() => analyzeSemantics(source, { documentKey: 'C:/a.frag' })).not.toThrow();
  });

  it('still accepts long generated expressions', () => {
    const sum = Array.from({ length: 2500 }, () => 'a').join(' + ');
    parseOk(`void f() { float x = ${sum}; x = a${'[0]'.repeat(400)}; }`);
  });

  it('survives very long operator and postfix chains', () => {
    const sum = Array.from({ length: 20000 }, () => 'a').join(' + ');
    const index = `a${'[0]'.repeat(20000)}`;
    const members = `a${'.b'.repeat(20000)}`;
    for (const expression of [sum, index, members]) {
      const result = analyze(`${HEADER}void f() { float x = ${expression}; }\n`);
      expect(result.ast.kind).toBe('TranslationUnit');
    }
  });

  it('reports a single diagnostic for a single mistake', () => {
    const result = parse(`${HEADER}void a() { float x = (1.0 + 2.0; }\n`);
    expect(errorsOf(result)).toHaveLength(1);
  });
});

describe('node identity', () => {
  it('gives every node a unique deterministic id and a consistent parent', () => {
    const source = `${HEADER}struct S { float a; };\nvoid main() { S s; for (int i = 0; i < 2; i++) { s.a += float(i); } }\n`;
    const first = parse(source).ast;
    const second = parse(source).ast;
    const ids: number[] = [];
    walk(first, (node) => {
      ids.push(node.id);
    });
    expect(new Set(ids).size).toBe(ids.length);
    expect(structure(first)).toBe(structure(second));
    const idsSecond: number[] = [];
    walk(second, (node) => {
      idsSecond.push(node.id);
    });
    expect(idsSecond).toEqual(ids);
    walk(first, (node) => {
      for (const child of (node.kind === 'FunctionDefinition' ? [node.prototype, node.body] : [])) {
        expect(child.parent).toBe(node);
      }
    });
  });

  it('findNodeAt returns the deepest node, preferring the file asked for', () => {
    const source = '#version 450\nvoid main() { float value = 1.0; }\n';
    const result = analyze(source);
    const at = (needle: string, delta = 0) => result.findNodeAt(source.indexOf(needle) + delta);
    expect(at('value')?.kind).toBe('Identifier');
    expect(at('1.0')?.kind).toBe('Literal');
    expect(at('main')?.kind).toBe('Identifier');
    expect(at('void')?.kind).toBe('TypeSpecifier');
    expect(result.findNodeAt(0, 7)).toBe(null);
  });
});
