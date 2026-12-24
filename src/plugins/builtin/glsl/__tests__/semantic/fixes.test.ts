// Every quick fix is applied and the result re-analysed: the diagnostic must be gone and nothing new may break.
import { describe, expect, it } from 'vitest';
import { applyEdits, codeActions, quickFixes } from '../../engine/service';
import { analyzeSemantics } from '../../engine/semantic';
import { build, main, problems } from './support';
import type { Setup } from './support';

type Case = [string, string, string, RegExp, Setup?];

const v330: Setup = { version: '330 core' };
const v430: Setup = { version: '430 core' };
const es: Setup = { version: '300 es' };
const vk: Setup = { api: 'vulkan' };

const CASES: Case[] = [
  ['add #version', 'GLSL1100', 'void main() {}\n', /#version 460 core/, { version: '' }],
  ['insert missing semicolon', 'GLSL1003', main('float a = 1.0\nfloat b = a;'), /Insert ';'/],
  ['add #extension', 'GLSL5002', main('float a = fma(1.0, 2.0, 3.0);'), /GL_ARB_gpu_shader5/, v330],
  ['raise #version', 'GLSL5001', 'uniform sampler2D s;\nout vec4 c;\n' + main('c = texture(s, vec2(0));'), /#version 130/, { version: '120' }],
  ['texture2D → texture', 'GLSL5003', 'uniform sampler2D s;\nout vec4 c;\n' + main('c = texture2D(s, vec2(0));'), /with 'texture'/, v430],
  ['gl_FragColor → out', 'GLSL5003', main('gl_FragColor = vec4(1.0);'), /out vec4 fragColor/, v430],
  ['attribute → in', 'GLSL5003', 'attribute vec3 p;\n' + main('gl_Position = vec4(p, 1.0);'), /attribute/, { version: '430 core', stage: 'vertex' }],
  ['gl_VertexID → gl_VertexIndex', 'GLSL5006', main('gl_Position = vec4(float(gl_VertexID));'), /gl_VertexIndex/, { api: 'vulkan', stage: 'vertex' }],
  ['add default precision', 'GLSL4009', 'out vec4 c;\n' + main('c = vec4(0.0);'), /precision highp float/, es],
  ['add flat', 'GLSL4002', 'in int id;\nout vec4 c;\n' + main('c = vec4(float(id));'), /flat/],
  ['add location', 'GLSL4015', 'layout(location = 0) in vec3 a;\nin vec3 b;\n' + main('gl_Position = vec4(a + b, 1.0);'), /location = 1/, { api: 'vulkan', stage: 'vertex' }],
  ['add binding', 'GLSL4015', 'uniform sampler2D s;\n' + main(''), /binding = 0/, vk],
  ['add binding into an existing layout', 'GLSL4015', 'layout(std140) uniform B { float x; };\n' + main(''), /binding = 0/, vk],
  ['int literal → float', 'GLSL3001', 'precision highp float;\n' + main('float a = 1;'), /1\.0/, es],
  ['explicit constructor', 'GLSL3001', main('float f = 1.5; int a = f;'), /int\(…\)/],
  ['int operand → float', 'GLSL3002', 'precision highp float;\n' + main('float a = 2.0; float b = a * 2;'), /2\.0/, es],
  ['explicit conversion', 'GLSL6005', 'uniform int n;\n' + main('float a = n;'), /float\(…\)/],
  ['declare local', 'GLSL2020', main('x = 1.0;'), /Declare local 'float x'/],
  ['declare uniform', 'GLSL2020', 'out vec4 c;\n' + main('c = tint * vec4(1.0);'), /Declare 'uniform vec4 tint'/],
  ['declare input', 'GLSL2020', 'out vec4 c;\n' + main('c = shade * vec4(1.0);'), /Declare 'in vec4 shade'/],
  ['add prototype', 'GLSL2022', main('later();') + 'void later() {}\n', /prototype/],
  ['add return', 'GLSL3029', 'float f() { }\n' + main('float a = f();'), /return/],
  ['add return on the missing path', 'GLSL6003', 'uniform bool b;\nfloat f() {\n  if (b) return 1.0;\n}\n' + main('float a = f();'), /return/],
  ['initialise variable', 'GLSL6001', main('vec3 v;\nvec3 w = v;'), /Initialise 'v'/],
  ['rename shadowing variable', 'GLSL6008', 'float x = 1.0;\n' + main('float x = 2.0; float y = x;'), /Rename to 'xLocal'/],
  ['remove unused variable', 'GLSL2004', main('  float unused = 1.0;'), /Remove unused/],
];

describe('quick fixes round trip', () => {
  it.each(CASES)('%s', (_name, code, source, title, setup) => {
    const { model, text } = build(source, setup);
    const diagnostic = model.diagnostics.find((d) => d.code === code);
    expect(diagnostic, model.diagnostics.map((d) => `${d.code} ${d.message}`).join('\n')).toBeDefined();
    const fix = quickFixes(model, diagnostic!).find((f) => title.test(f.title));
    expect(fix, quickFixes(model, diagnostic!).map((f) => f.title).join(', ')).toBeDefined();
    const fixed = applyEdits(text, fix!.edits);
    const after = analyzeSemantics(fixed, { documentKey: 'test.glsl', target: { api: setup?.api, stage: setup?.stage ?? 'fragment' } });
    expect(after.diagnostics.filter((d) => d.code === code), fixed).toEqual([]);
    const before = problems(model);
    expect(problems(after).filter((p) => !before.includes(p)), fixed).toEqual([]);
  });
});

/** Applies the action called `title` to the selection between the two `¦` markers (or at the single one). */
function refactor(source: string, title: RegExp, setup?: Setup): { fixed: string; errors: string[] } {
  const start = source.indexOf('¦');
  const second = source.indexOf('¦', start + 1);
  const clean = source.replace(/¦/g, '');
  const { model, text, shift } = build(clean, setup);
  const range = { start: start + shift, end: (second < 0 ? start : second - 1) + shift };
  const action = codeActions(model, range).find((a) => title.test(a.title));
  expect(action, codeActions(model, range).map((a) => a.title).join(', ')).toBeDefined();
  const fixed = applyEdits(text, action!.edits);
  const after = analyzeSemantics(fixed, { documentKey: 'test.glsl', target: { api: /Vulkan/.test(action!.title) ? 'vulkan' : setup?.api, stage: setup?.stage ?? 'fragment' } });
  return { fixed, errors: after.diagnostics.filter((d) => d.severity === 'error').map((d) => `${d.code} ${d.message}`) };
}

describe('refactorings', () => {
  it.each([
    ['extract variable', 'out vec4 c;\nvoid main() {\n    c = vec4(¦0.5 * 2.0¦);\n}\n', /local variable/, 'float value = 0.5 * 2.0;'],
    ['extract function with parameters', 'out vec4 c;\nvoid main() {\n    float k = 2.0;\n    c = vec4(¦k * 0.5¦);\n}\n', /to function/, 'float extracted(float k)'],
    ['extract statements', 'out vec4 c;\nvoid main() {\n    float a = 0.0;\n    ¦a += 1.0;\n    a *= 2.0;¦\n    c = vec4(a);\n}\n', /to function/, 'void extracted(inout float a)'],
    ['inline variable', 'out vec4 c;\nvoid main() {\n    float ¦k = 1.0 + 2.0;\n    c = vec4(k * 2.0);\n}\n', /Inline/, 'vec4((1.0 + 2.0) * 2.0)'],
    ['define → const', '¦#define SCALE 2.5\nout vec4 c;\nvoid main() { c = vec4(SCALE); }\n', /to a const/, 'const float SCALE = 2.5;'],
    ['const → define', '¦const int N = 4;\nvoid main() { float a[N]; }\n', /to #define/, '#define N 4'],
    ['layout documentation', 'uniform ¦B { float a; vec3 b; };\nvoid main() {}\n', /memory layout/, 'offset   16  size   12  vec3 b'],
    ['sort uniforms', '¦uniform float b;\nuniform float a;\nvoid main() {}\n', /Sort/, 'uniform float a;\nuniform float b;'],
    ['renumber locations', '¦layout(location = 3) out vec4 a;\nlayout(location = 7) out vec4 b;\nvoid main() {}\n', /Renumber/, 'location = 1) out vec4 b'],
    ['port to Vulkan', '¦in vec2 uv;\nout vec4 c;\nuniform float t;\nuniform sampler2D s;\nvoid main() { c = texture(s, uv) * t; }\n', /Vulkan/, 'uniform Globals'],
    ['port to ES', '¦out vec4 c;\nvoid main() { c = vec4(1.0); }\n', /ES 3/, '#version 310 es\nprecision highp float;'],
  ])('%s', (_name, source, title, expected) => {
    const { fixed, errors } = refactor(source, title);
    expect(fixed).toContain(expected);
    expect(errors, fixed).toEqual([]);
  });

  it('converts a legacy shader to modern GLSL', () => {
    const { fixed, errors } = refactor('¦varying vec2 uv;\nuniform sampler2D s;\nvoid main() { gl_FragColor = texture2D(s, uv); }\n', /modern/, { version: '120' });
    expect(fixed).toContain('#version 330 core');
    expect(fixed).toContain('in vec2 uv;');
    expect(fixed).toContain('fragColor = texture(s, uv);');
    expect(errors).toEqual([]);
  });

  it('ports an ES shader to desktop GLSL', () => {
    const { fixed, errors } = refactor('¦precision mediump float;\nout vec4 c;\nvoid main() { c = vec4(1.0); }\n', /desktop/, { version: '300 es' });
    expect(fixed).not.toContain('precision');
    expect(errors).toEqual([]);
  });
});
