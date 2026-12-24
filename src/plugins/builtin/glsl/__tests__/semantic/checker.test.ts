// Checker rules: `§` marks where the expected diagnostic starts.
import { describe, expect, it } from 'vitest';
import { NEGATIVE, POSITIVE } from './cases';
import { build, main, problems } from './support';
import type { Setup } from './support';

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
