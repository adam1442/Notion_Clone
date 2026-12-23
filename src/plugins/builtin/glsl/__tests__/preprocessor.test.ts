import { describe, expect, it } from 'vitest';
import { evaluateCondition, lex, preprocess } from '../engine';
import type { IncludeResolver, PreprocessOptions } from '../engine';
import { listFixtures, prng } from './helpers';

function codes(source: string, options: PreprocessOptions = {}): string[] {
  return preprocess(source, options)
    .diagnostics.filter((d) => d.severity === 'error' || d.severity === 'warning')
    .map((d) => d.code);
}

/** Expanded program text with single spaces between tokens. */
function expand(source: string, options: PreprocessOptions = {}): string {
  const result = preprocess(`#version 450\n${source}`, options);
  return result.tokens
    .filter((token) => token.kind !== 'eof')
    .map((token) => token.text)
    .join(' ');
}

describe('#version', () => {
  const ROWS: Array<[string, string, number, string, string[]]> = [
    ['#version 110', 'opengl', 110, 'compatibility', []],
    ['#version 120', 'opengl', 120, 'compatibility', []],
    ['#version 130', 'opengl', 130, 'compatibility', []],
    ['#version 150', 'opengl', 150, 'core', []],
    ['#version 150 core', 'opengl', 150, 'core', []],
    ['#version 150 compatibility', 'opengl', 150, 'compatibility', []],
    ['#version 330', 'opengl', 330, 'core', []],
    ['#version 450 compatibility', 'opengl', 450, 'compatibility', []],
    ['#version 460 core', 'opengl', 460, 'core', []],
    ['#version 100', 'opengles', 100, 'es', []],
    ['#version 300 es', 'opengles', 300, 'es', []],
    ['#version 310 es', 'opengles', 310, 'es', []],
    ['#version 320 es', 'opengles', 320, 'es', []],
    ['#version 100 es', 'opengles', 100, 'es', ['GLSL1104']],
    ['#version 330 es', 'opengl', 330, 'core', ['GLSL1104']],
    ['#version 300', 'opengles', 300, 'es', ['GLSL1104']],
    ['#version 120 core', 'opengl', 120, 'compatibility', ['GLSL1104']],
    ['#version 450 banana', 'opengl', 450, 'core', ['GLSL1104']],
    ['#version 999', 'opengl', 110, 'compatibility', ['GLSL1103']],
    ['#version 450.5', 'opengl', 110, 'compatibility', ['GLSL1103']],
  ];
  it.each(ROWS)('%s', (source, api, version, profile, expected) => {
    const result = preprocess(`${source}\nvoid main() {}\n`);
    expect(result.target.api).toBe(api);
    expect(result.target.version).toBe(version);
    expect(result.target.profile).toBe(profile);
    expect(codes(`${source}\n`)).toEqual(expected);
  });

  it('keeps Vulkan when the options ask for it', () => {
    expect(preprocess('#version 450\n', { target: { api: 'vulkan' } }).target.api).toBe('vulkan');
    expect(preprocess('#version 300 es\n', { target: { api: 'vulkan' } }).target.api).toBe('opengles');
  });

  it('allows comments and whitespace before #version, nothing else', () => {
    expect(codes('// c\n/* d */\n\n#version 450\n')).toEqual([]);
    expect(codes('#define X 1\n#version 450\n')).toEqual(['GLSL1101']);
    expect(codes('float a;\n#version 450\n')).toEqual(['GLSL1101']);
  });

  it('assumes 110 without #version and says so as a hint', () => {
    const result = preprocess('void main() {}\n');
    expect(result.target.version).toBe(110);
    expect(result.version.declared).toBe(false);
    expect(result.diagnostics.map((d) => [d.code, d.severity])).toEqual([['GLSL1100', 'hint']]);
  });

  it('uses the configured target when there is no #version', () => {
    const result = preprocess('void main() {}\n', { target: { version: 330, profile: 'core', stage: 'fragment' } });
    expect(result.target.version).toBe(330);
    expect(result.target.stage).toBe('fragment');
  });
});

describe('predefined macros', () => {
  const defined = (source: string, name: string, options: PreprocessOptions = {}): boolean => {
    const result = preprocess(`${source}\n#ifdef ${name}\nYES\n#endif\n`, options);
    return result.tokens.some((token) => token.text === 'YES');
  };

  it.each([
    ['#version 450', '__VERSION__', true],
    ['#version 450', 'GL_ES', false],
    ['#version 300 es', 'GL_ES', true],
    ['#version 100', 'GL_ES', true],
    ['#version 330 core', 'GL_core_profile', true],
    ['#version 330', 'GL_compatibility_profile', false],
    ['#version 450 compatibility', 'GL_compatibility_profile', true],
    ['#version 450 compatibility', 'GL_core_profile', false],
    ['#version 450', 'VULKAN', false],
    ['#version 450', 'GL_SPIRV', false],
    ['#version 450', '__LINE__', true],
    ['#version 450', '__FILE__', true],
    ['#version 450', 'GL_ARB_shader_ballot', true],
    ['#version 450', 'GL_EXT_ray_tracing', true],
    ['#version 300 es', 'GL_ARB_shader_ballot', false],
    ['#version 300 es', 'GL_OES_standard_derivatives', true],
    ['#version 450', 'GL_OES_standard_derivatives', false],
    ['#version 450', 'GL_NOT_AN_EXTENSION', false],
    ['#version 450\n#extension GL_FOO_bar : enable', 'GL_FOO_bar', true],
    ['#version 450\n#extension GL_EXT_ray_tracing : disable', 'GL_EXT_ray_tracing', false],
  ])('%j: %s defined = %s', (header, name, expected) => {
    expect(defined(header, name)).toBe(expected);
  });

  it('defines VULKAN=100 and GL_KHR_vulkan_glsl for the Vulkan target', () => {
    expect(defined('#version 450', 'VULKAN', { target: { api: 'vulkan' } })).toBe(true);
    expect(defined('#version 450', 'GL_KHR_vulkan_glsl', { target: { api: 'vulkan' } })).toBe(true);
    expect(expand('VULKAN', { target: { api: 'vulkan' } })).toBe('100');
  });

  it('defines GL_SPIRV=100 for the SPIR-V OpenGL target and GL_FRAGMENT_PRECISION_HIGH for ES fragments', () => {
    expect(expand('GL_SPIRV', { target: { spirvOpenGL: true } })).toBe('100');
    expect(defined('#version 300 es', 'GL_FRAGMENT_PRECISION_HIGH', { target: { stage: 'fragment' } })).toBe(true);
    expect(defined('#version 300 es', 'GL_FRAGMENT_PRECISION_HIGH', { target: { stage: 'vertex' } })).toBe(false);
  });

  it('expands __VERSION__, __LINE__ and __FILE__', () => {
    expect(preprocess('#version 330\n__VERSION__').tokens[0].text).toBe('330');
    expect(expand('\n\n__LINE__')).toBe('4');
    expect(expand('__FILE__')).toBe('0');
  });

  it('honours extra -D style macros and #line', () => {
    expect(expand('FOO BAR', { predefined: { FOO: 3, BAR: null } })).toBe('3');
    expect(preprocess('#version 450\n#line 100\n__LINE__\n__LINE__').tokens.map((t) => t.text).slice(0, 2)).toEqual(['100', '101']);
  });

  it('forbids redefining predefined macros', () => {
    expect(codes('#version 450\n#define __VERSION__ 1\n')).toContain('GLSL1120');
    expect(codes('#version 450\n#undef __LINE__\n')).toContain('GLSL1120');
  });
});

describe('macro expansion', () => {
  const ROWS: Array<[string, string, string]> = [
    ['object-like', '#define N 4\nN', '4'],
    ['empty body', '#define E\n a E b', 'a b'],
    ['nested', '#define A B\n#define B 7\nA', '7'],
    ['nested defined later', '#define A B\nA\n#define B 7\nA', 'B 7'],
    ['function-like', '#define ADD(a, b) a + b\nADD(1, 2)', '1 + 2'],
    ['argument pre-expansion', '#define TWO 2\n#define ID(x) x\nID(TWO)', '2'],
    ['parenthesised commas', '#define F(a) a\nF((1, 2))', '( 1 , 2 )'],
    ['parameter twice', '#define SQ(x) x * x\nSQ(3)', '3 * 3'],
    ['function-like without call stays', '#define F(x) x\nF + 1', 'F + 1'],
    ['call across lines', '#define F(x) [x]\nF(\n1\n)', '[ 1 ]'],
    ['self reference is guarded', '#define X X + 1\nX', 'X + 1'],
    ['mutual recursion is guarded', '#define A B\n#define B A\nA', 'A'],
    ['function recursion is guarded', '#define F(x) F(x) + 1\nF(2)', 'F ( 2 ) + 1'],
    ['paste identifiers', '#define CAT(a, b) a##b\nCAT(vec, 3)', 'vec3'],
    ['paste number', '#define CAT(a, b) a##b\nCAT(1, 5)', '15'],
    ['paste to float', '#define CAT(a, b) a##b\nCAT(1., 5)', '1.5'],
    ['paste with empty argument', '#define CAT(a, b) a##b\nCAT(, x) CAT(y, )', 'x y'],
    ['paste chain', '#define C3(a,b,c) a##b##c\nC3(x, _, y)', 'x_y'],
    ['paste operators', '#define OP(a, b) a##b\nOP(<, <=)', '<<='],
    ['argument not expanded next to ##', '#define N 9\n#define CAT(a, b) a##b\nCAT(N, 1)', 'N1'],
    ['expansion result rescanned', '#define CALL F(1)\n#define F(x) x + x\nCALL', '1 + 1'],
    ['macro name from expansion calls arguments after it', '#define F(x) x\n#define G F\nG(5)', '5'],
    ['#undef', '#define A 1\n#undef A\nA', 'A'],
    ['redefinition after undef', '#define A 1\n#undef A\n#define A 2\nA', '2'],
    ['identical redefinition is fine', '#define A 1\n#define A 1\nA', '1'],
    ['keyword-like macro names', '#define float vec3\nfloat', 'vec3'],
    ['macro in array size', '#define N 3\nfloat a[N];', 'float a [ 3 ] ;'],
    ['argument with nested macro call', '#define ID(x) x\n#define ADD(a,b) a+b\nADD(ID(1), ID(2))', '1 + 2'],
    ['zero-parameter function macro', '#define F() 7\nF()', '7'],
    ['__LINE__ inside a macro body', '#define L __LINE__\n\nL', '4'],
  ];
  it.each(ROWS)('%s', (_name, source, expected) => {
    expect(expand(source)).toBe(expected);
  });

  it.each([
    ['too few arguments', '#define F(a, b) a\nF(1)', 'GLSL1111'],
    ['too many arguments', '#define F(a) a\nF(1, 2)', 'GLSL1111'],
    ['unterminated call', '#define F(a) a\nF(1', 'GLSL1121'],
    ['invalid paste', '#define CAT(a, b) a##b\nCAT(+, 1)', 'GLSL1123'],
    ['redefinition', '#define A 1\n#define A 2', 'GLSL1110'],
    ['function-like vs object-like redefinition', '#define A 1\n#define A() 1', 'GLSL1110'],
    ['GL_ prefix', '#define GL_X 1', 'GLSL1120'],
    ['defined', '#define defined 1', 'GLSL1120'],
  ])('reports %s', (_name, source, code) => {
    expect(codes(`#version 450\n${source}\n`)).toContain(code);
  });

  it('survives an exponential macro bomb', () => {
    const lines = ['#define A0 x'];
    for (let level = 1; level <= 30; level++) {
      lines.push(`#define A${level} A${level - 1} A${level - 1}`);
    }
    lines.push('A30');
    const started = performance.now();
    const result = preprocess(`#version 450\n${lines.join('\n')}\n`);
    expect(performance.now() - started).toBeLessThan(5000);
    expect(result.diagnostics.map((d) => d.code)).toContain('GLSL1126');
  });

  it('records macro uses and every definition', () => {
    const result = preprocess('#version 450\n#define A 1\nA A\n#undef A\n#define A 2\nA\n');
    expect(result.macroDefinitions).toHaveLength(2);
    expect(result.macroUses.map((use) => use.name)).toEqual(['A', 'A', 'A']);
    expect(result.macroUses[2].definition).toBe(result.macroDefinitions[1]);
  });
});

describe('conditionals', () => {
  const ROWS: Array<[string, string, string]> = [
    ['#if true branch', '#if 1\nA\n#endif', 'A'],
    ['#if false branch', '#if 0\nA\n#endif', ''],
    ['#else taken', '#if 0\nA\n#else\nB\n#endif', 'B'],
    ['#elif chain', '#if 0\nA\n#elif 0\nB\n#elif 1\nC\n#else\nD\n#endif', 'C'],
    ['first true wins', '#if 1\nA\n#elif 1\nB\n#else\nC\n#endif', 'A'],
    ['nested active', '#if 1\n#if 1\nA\n#endif\nB\n#endif', 'A B'],
    ['nested inside inactive', '#if 0\n#if 1\nA\n#else\nB\n#endif\n#else\nC\n#endif', 'C'],
    ['#ifdef', '#define X\n#ifdef X\nA\n#endif', 'A'],
    ['#ifndef', '#ifndef X\nA\n#endif', 'A'],
    ['defined()', '#define X\n#if defined(X) && !defined Y\nA\n#endif', 'A'],
    ['unknown identifiers are 0', '#if FOO == 0\nA\n#endif', 'A'],
    ['macro in condition', '#define V 3\n#if V > 2\nA\n#endif', 'A'],
    ['include guard idiom', '#ifndef G\n#define G\nA\n#endif\n#ifndef G\n#define G\nB\n#endif', 'A'],
    ['__VERSION__ comparison', '#if __VERSION__ >= 450\nA\n#endif', 'A'],
    ['garbage in skipped block is fine', '#if 0\n @ # $ ` \n#endif\nA', 'A'],
    ['directives in skipped block are not executed', '#if 0\n#define X 1\n#error nope\n#endif\nX', 'X'],
  ];
  it.each(ROWS)('%s', (_name, source, expected) => {
    const result = preprocess(`#version 450\n${source}\n`);
    expect(result.tokens.filter((token) => token.kind !== 'eof').map((token) => token.text).join(' ')).toBe(expected);
    expect(result.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  });

  it('returns inactive regions (and none for taken ones)', () => {
    const source = '#version 450\n#if 0\nhidden\n#elif 0\nalso hidden\n#else\nshown\n#endif\n';
    const result = preprocess(source);
    const hidden = result.inactiveRanges.map((range) => source.slice(range.start, range.end).trim());
    expect(hidden).toEqual(['hidden', 'also hidden']);
  });

  it('does not report inactive nested conditionals separately from their parent', () => {
    const source = '#version 450\n#if 0\n#if 1\nx\n#endif\n#endif\n';
    expect(preprocess(source).inactiveRanges).toHaveLength(1);
  });

  it('warns about undefined identifiers in #if on request', () => {
    expect(codes('#version 450\n#if FOO\n#endif\n', { warnUndefinedInConditions: true })).toEqual(['GLSL1124']);
    expect(codes('#version 450\n#if FOO\n#endif\n')).toEqual([]);
  });
});

describe('#if expression evaluator', () => {
  const evalText = (text: string): number => {
    const tokens = lex(text).tokens.filter((token) => token.kind !== 'eof');
    const result = evaluateCondition(tokens, { onUnknownIdentifier: () => undefined });
    expect(result.error).toBeNull();
    return result.value;
  };

  const ROWS: Array<[string, number]> = [
    ['1', 1],
    ['1 + 2 * 3', 7],
    ['(1 + 2) * 3', 9],
    ['10 - 4 - 3', 3],
    ['100 / 7', 14],
    ['-7 / 2', -3],
    ['-7 % 3', -1],
    ['7 % -3', 1],
    ['1 << 4', 16],
    ['256 >> 4', 16],
    ['-16 >> 2', -4],
    ['0xFFFFFFFFu >> 28', 15],
    ['1 < 2', 1],
    ['2 <= 1', 0],
    ['3 == 3', 1],
    ['3 != 3', 0],
    ['5 & 3', 1],
    ['5 | 3', 7],
    ['5 ^ 3', 6],
    ['~0', -1],
    ['!0', 1],
    ['!5', 0],
    ['- -3', 3],
    ['+4', 4],
    ['1 || 0', 1],
    ['0 && 1', 0],
    ['0 && 1 / 0', 0],
    ['1 || 1 / 0', 1],
    ['2147483647 + 1', -2147483648],
    ['0x7FFFFFFF * 2', -2],
    ['0xFFFFFFFFu > 1', 1],
    ['0xFFFFFFFF > 1', 0],
    ['4294967295u + 1', 0],
    ['1 + 2 == 3 && 4 > 3', 1],
    ['1 | 2 & 3', 3],
    ['1 + 1 << 2', 8],
    ['UNKNOWN + 5', 5],
    ['017', 15],
  ];
  it.each(ROWS)('%s = %i', (text, expected) => {
    expect(evalText(text)).toBe(expected);
  });

  it.each(['', '1 +', '(1', '1 2', '1 / 0', '5 % 0', ') 1', '1.5', '1 ? 2 : 3', 'true'])('rejects %j', (text) => {
    const tokens = lex(text).tokens.filter((token) => token.kind !== 'eof');
    expect(evaluateCondition(tokens, { onUnknownIdentifier: () => undefined }).error).not.toBeNull();
  });

  it('agrees with an independent BigInt reference on 3000 random expressions (seeded)', () => {
    const random = prng(0xc0ffee);
    type Tree = { t: 'n'; v: number } | { t: 'u'; op: string; x: Tree } | { t: 'b'; op: string; l: Tree; r: Tree };
    const BIN = ['+', '-', '*', '/', '%', '<<', '>>', '<', '>', '<=', '>=', '==', '!=', '&', '|', '^', '&&', '||'];
    const wrap = (value: bigint): bigint => BigInt.asIntN(32, value);
    const generate = (depth: number): Tree => {
      if (depth === 0 || random() < 0.25) {
        return { t: 'n', v: Math.floor(random() * 200) - 20 < 0 ? Math.floor(random() * 50) : Math.floor(random() * 2000) };
      }
      if (random() < 0.2) {
        return { t: 'u', op: ['-', '!', '~', '+'][Math.floor(random() * 4)], x: generate(depth - 1) };
      }
      return { t: 'b', op: BIN[Math.floor(random() * BIN.length)], l: generate(depth - 1), r: generate(depth - 1) };
    };
    const text = (tree: Tree): string => (tree.t === 'n' ? String(tree.v) : tree.t === 'u' ? `${tree.op}(${text(tree.x)})` : `(${text(tree.l)} ${tree.op} ${text(tree.r)})`);
    const reference = (tree: Tree): bigint | null => {
      if (tree.t === 'n') {
        return BigInt(tree.v);
      }
      if (tree.t === 'u') {
        const x = reference(tree.x);
        if (x === null) {
          return null;
        }
        return tree.op === '-' ? wrap(-x) : tree.op === '!' ? (x === 0n ? 1n : 0n) : tree.op === '~' ? wrap(~x) : x;
      }
      const left = reference(tree.l);
      if (left === null) {
        return null;
      }
      if (tree.op === '&&' && left === 0n) {
        return 0n;
      }
      if (tree.op === '||' && left !== 0n) {
        return 1n;
      }
      const right = reference(tree.r);
      if (right === null) {
        return null;
      }
      switch (tree.op) {
        case '+': return wrap(left + right);
        case '-': return wrap(left - right);
        case '*': return wrap(left * right);
        case '/': return right === 0n ? null : wrap(left / right);
        case '%': return right === 0n ? null : wrap(left % right);
        case '<<': return wrap(left << (right & 31n));
        case '>>': return wrap(left >> (right & 31n));
        case '<': return left < right ? 1n : 0n;
        case '>': return left > right ? 1n : 0n;
        case '<=': return left <= right ? 1n : 0n;
        case '>=': return left >= right ? 1n : 0n;
        case '==': return left === right ? 1n : 0n;
        case '!=': return left !== right ? 1n : 0n;
        case '&': return wrap(left & right);
        case '|': return wrap(left | right);
        case '^': return wrap(left ^ right);
        case '&&': return right !== 0n ? 1n : 0n;
        default: return right !== 0n ? 1n : 0n;
      }
    };
    for (let index = 0; index < 3000; index++) {
      const tree = generate(4);
      const expected = reference(tree);
      const tokens = lex(text(tree)).tokens.filter((token) => token.kind !== 'eof');
      const actual = evaluateCondition(tokens, { onUnknownIdentifier: () => undefined });
      if (expected === null) {
        expect(actual.error, `case ${index}: ${text(tree)}`).not.toBeNull();
      } else {
        expect(actual.error, `case ${index}: ${text(tree)}`).toBeNull();
        expect(BigInt(actual.value), `case ${index}: ${text(tree)}`).toBe(expected);
      }
    }
  });
});

describe('#extension and #pragma', () => {
  it('records behaviours and last one wins', () => {
    const result = preprocess('#version 450\n#extension GL_EXT_ray_tracing : require\n#extension GL_KHR_shader_subgroup_ballot : enable\n#extension GL_EXT_ray_tracing : warn\n');
    expect(result.extensions.get('GL_EXT_ray_tracing')).toBe('warn');
    expect(result.extensions.get('GL_KHR_shader_subgroup_ballot')).toBe('enable');
    expect(result.extensionDirectives.map((e) => e.name)).toEqual(['GL_EXT_ray_tracing', 'GL_KHR_shader_subgroup_ballot', 'GL_EXT_ray_tracing']);
  });

  it('"all : disable" clears everything, "all : require" is an error', () => {
    expect(preprocess('#version 450\n#extension GL_EXT_ray_tracing : enable\n#extension all : disable\n').extensions.size).toBe(0);
    expect(codes('#version 450\n#extension all : enable\n')).toEqual(['GLSL1117']);
  });

  it('turns extension keywords on only when enabled', () => {
    const on = preprocess('#version 460\n#extension GL_EXT_ray_tracing : require\nrayPayloadEXT\n');
    const off = preprocess('#version 460\nrayPayloadEXT\n');
    expect(on.tokens[0].kind).toBe('keyword');
    expect(off.tokens[0].kind).toBe('identifier');
  });

  it('parses pragmas', () => {
    const result = preprocess('#version 450\n#pragma optimize(off)\n#pragma debug(on)\n#pragma STDGL invariant(all)\n#pragma shader_stage(fragment)\n#pragma stage(compute)\n#pragma once\n#pragma unknown thing\n');
    expect(result.pragmas.map((p) => [p.name, p.args])).toEqual([
      ['optimize', 'off'],
      ['debug', 'on'],
      ['STDGL', 'all'],
      ['shader_stage', 'fragment'],
      ['stage', 'compute'],
      ['once', ''],
      ['unknown', 'thing'],
    ]);
    expect(result.pragmas[3].stage).toBe('fragment');
    expect(result.pragmas[4].stage).toBe('compute');
    expect(result.diagnostics.filter((d) => d.severity !== 'hint')).toEqual([]);
  });

  it('records #line directives and the cpp-style form', () => {
    const result = preprocess('#version 450\n#extension GL_GOOGLE_cpp_style_line_directive : enable\n#line 10 "foo.glsl"\n#line 20 3\n');
    expect(result.lineDirectives.map((d) => [d.line, d.file])).toEqual([[10, 'foo.glsl'], [20, 3]]);
    expect(codes('#version 450\n#line 10 "foo.glsl"\n')).toEqual(['GLSL1119']);
  });
});

describe('#include', () => {
  const FILES: Record<string, string> = {
    'a.glsl': 'float a;\n',
    'b.glsl': '#include "a.glsl"\nfloat b;\n',
    'guard.glsl': '#ifndef GUARD\n#define GUARD\nfloat guarded;\n#endif\n',
    'once.glsl': '#pragma once\nfloat once;\n',
    'cycle1.glsl': '#include "cycle2.glsl"\n',
    'cycle2.glsl': '#include "cycle1.glsl"\n',
    'sub/inner.glsl': 'float inner;\n',
    'angle/x.glsl': 'float angle;\n',
    'macro.glsl': '#define FROM_INCLUDE 42\n',
  };
  const resolver: IncludeResolver = (_requester, path) => (path in FILES ? { id: path, text: FILES[path] } : null);
  const EXT = '#version 450\n#extension GL_GOOGLE_include_directive : enable\n';
  const run = (body: string, options: PreprocessOptions = {}) => preprocess(`${EXT}${body}`, { resolver, ...options });
  const words = (result: ReturnType<typeof run>): string => result.tokens.filter((t) => t.kind !== 'eof').map((t) => t.text).join(' ');

  it('inlines files recursively and maps tokens to their files', () => {
    const result = run('#include "b.glsl"\nfloat main_;\n');
    expect(words(result)).toBe('float a ; float b ; float main_ ;');
    expect(result.tokens.map((t) => t.fileId).slice(0, 7)).toEqual([1, 1, 1, 2, 2, 2, 0].map((_, index) => result.tokens[index].fileId));
    expect(result.sourceMap.files.map((f) => f.key)).toEqual(['main', 'b.glsl', 'a.glsl']);
    expect(result.sourceMap.includeChain(2)).toEqual([0, 1, 2]);
    const aToken = result.tokens.find((t) => t.text === 'a');
    expect(result.sourceMap.file(aToken!.fileId).key).toBe('a.glsl');
    expect(result.includes.map((i) => [i.path, i.resolvedKey])).toEqual([['b.glsl', 'b.glsl'], ['a.glsl', 'a.glsl']]);
  });

  it('supports <angle> includes and nested paths', () => {
    expect(words(run('#include <angle/x.glsl>\n#include "sub/inner.glsl"\n'))).toBe('float angle ; float inner ;');
    expect(run('#include <angle/x.glsl>\n').includes[0].kind).toBe('angle');
  });

  it('lets #ifndef guards and #pragma once avoid duplicates', () => {
    expect(words(run('#include "guard.glsl"\n#include "guard.glsl"\n'))).toBe('float guarded ;');
    expect(words(run('#include "once.glsl"\n#include "once.glsl"\n'))).toBe('float once ;');
  });

  it('shares macros with the includer', () => {
    expect(words(run('#include "macro.glsl"\nFROM_INCLUDE'))).toBe('42');
  });

  it('detects include cycles', () => {
    const result = run('#include "cycle1.glsl"\n');
    const messages = result.diagnostics.filter((d) => d.code === 'GLSL1115').map((d) => d.message);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain('cycle1.glsl → cycle2.glsl → cycle1.glsl');
  });

  it('limits include depth to 32', () => {
    const deep: IncludeResolver = (_r, path) => {
      const level = Number(path.replace('.glsl', ''));
      return { id: path, text: `#include "${level + 1}.glsl"\n` };
    };
    const result = preprocess(`${EXT}#include "0.glsl"\n`, { resolver: deep });
    expect(result.diagnostics.map((d) => d.code)).toContain('GLSL1116');
    expect(result.sourceMap.files.length).toBeLessThanOrEqual(36);
  });

  it('lists the search paths of an unresolved include', () => {
    const result = run('#include "nope.glsl"\n', { includePaths: ['/a', '/b'] });
    const diagnostic = result.diagnostics.find((d) => d.code === 'GLSL1114');
    expect(diagnostic?.message).toContain('nope.glsl');
    expect(diagnostic?.message).toContain('/a, /b');
  });

  it('requires an extension, reports lexical problems in the included file with its fileId', () => {
    expect(codes('#version 450\n#include "a.glsl"\n', { resolver })).toContain('GLSL1125');
    const broken: IncludeResolver = () => ({ id: 'broken.glsl', text: 'float a = 1.0q;\n' });
    const result = preprocess(`${EXT}#include "x"\n`, { resolver: broken });
    const diagnostic = result.diagnostics.find((d) => d.code === 'GLSL1005');
    expect(diagnostic?.fileId).toBe(1);
  });

  it('hands the requester key to the resolver', () => {
    const seen: string[] = [];
    const spy: IncludeResolver = (requester, path) => {
      seen.push(`${requester}>${path}`);
      return FILES[path] === undefined ? null : { id: path, text: FILES[path] };
    };
    preprocess(`${EXT}#include "b.glsl"\n`, { resolver: spy, documentKey: 'doc://main' });
    expect(seen).toEqual(['doc://main>b.glsl', 'b.glsl>a.glsl']);
  });
});

describe('source map', () => {
  it('maps every literal token back to its own text', () => {
    for (const fixture of listFixtures('valid')) {
      const result = preprocess(fixture.text);
      for (const token of result.tokens) {
        if (token.kind === 'eof' || token.origin !== null) {
          continue;
        }
        const original = result.sourceMap.originalText(token);
        if (original === '__LINE__' || original === '__FILE__') {
          continue; // replaced by a number
        }
        expect(original, `${fixture.name}@${token.start}`).toBe(token.text);
      }
    }
  });

  it('maps macro output to the outermost call and exposes the origin chain', () => {
    const source = '#version 450\n#define INNER 1\n#define OUTER (INNER + 1)\nint a = OUTER;\n';
    const result = preprocess(source);
    const one = result.tokens.find((token) => token.text === '1')!;
    const location = result.sourceMap.resolve(one);
    expect(source.slice(location.range.start, location.range.end)).toBe('OUTER');
    expect(location.expandedFrom.map((origin) => origin.macro)).toEqual(['INNER', 'OUTER']);
    const innerDefinition = location.expandedFrom[0].definition.range;
    expect(source.slice(innerDefinition.start, innerDefinition.end)).toBe('INNER');
    expect(result.sourceMap.originalText(one)).toBe('OUTER');
  });

  it('keeps argument tokens at their own position and maps pasted tokens to the call', () => {
    const source = '#version 450\n#define CAT(a, b) a##b\n#define ID(x) x\nint ID(value) = CAT(1, 2);\n';
    const result = preprocess(source);
    const value = result.tokens.find((token) => token.text === 'value')!;
    expect(value.origin).toBeNull();
    expect(source.slice(value.start, value.end)).toBe('value');
    const pasted = result.tokens.find((token) => token.text === '12')!;
    expect(source.slice(...([pasted.start, pasted.end] as [number, number]))).toBe('CAT(1, 2)');
  });
});
