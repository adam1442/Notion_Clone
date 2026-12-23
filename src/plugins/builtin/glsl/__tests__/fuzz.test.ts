import { describe, expect, it } from 'vitest';
import { analyze, lex, printTokens, walk } from '../engine';
import { listFixtures, optionsFor, prng } from './helpers';

const valid = listFixtures('valid');
const CHARS = '(){}[];,.=+-*/<>!&|^?:#"\'\\@$ \n\t0123456789abcxyz_ layout in out uniform void float vec3 struct if else for return';
const WORDS = ['layout', 'struct', '#if', '#endif', '#define X', '(', ')', '{', '}', ';', 'float', 'vec4', 'uniform', 'in', 'out', '=', '.', ',', '/*', '*/', '//', '#include "x"', '#extension A : enable', '\\\n', '😀', 'ر'];
const BUDGET_MS = 150; // spec: ≤ 50 ms per case; ×3 margin for shared CI machines

function mutate(text: string, random: () => number): string {
  const kind = Math.floor(random() * 7);
  const at = Math.floor(random() * (text.length + 1));
  switch (kind) {
    case 0:
      return text.slice(0, at);
    case 1:
      return text.slice(0, at) + text.slice(at + 1 + Math.floor(random() * 5));
    case 2:
      return text.slice(0, at) + CHARS[Math.floor(random() * CHARS.length)] + text.slice(at);
    case 3:
      return text.slice(0, at) + WORDS[Math.floor(random() * WORDS.length)] + text.slice(at);
    case 4: {
      const lines = text.split('\n');
      lines.splice(Math.floor(random() * lines.length), 1);
      return lines.join('\n');
    }
    case 5: {
      const lines = text.split('\n');
      const line = Math.floor(random() * lines.length);
      lines.splice(line, 0, lines[line]);
      return lines.join('\n');
    }
    default: {
      const other = Math.floor(random() * (text.length + 1));
      return text.slice(0, Math.min(at, other)) + text.slice(Math.max(at, other));
    }
  }
}

describe.each(valid)('fuzz: $name', (fixture) => {
  it('never throws or hangs on truncations and mutations (seeded)', () => {
    const options = optionsFor(fixture, 'valid');
    for (let round = 0; round < 24; round++) {
      const seed = (round + 1) * 7919 + fixture.name.length * 104729;
      const random = prng(seed);
      let text = fixture.text;
      const steps = 1 + Math.floor(random() * 3);
      for (let step = 0; step < steps; step++) {
        text = mutate(text, random);
      }
      const started = performance.now();
      let failure: unknown = null;
      try {
        const result = analyze(text, options);
        walk(result.ast, (node) => {
          if (node.range.end < node.range.start) {
            throw new Error(`inverted range on ${node.kind}`);
          }
        });
        expect(printTokens(lex(text).tokens)).toBe(text);
      } catch (error) {
        failure = error;
      }
      const elapsed = performance.now() - started;
      expect(failure, `seed ${seed} (${fixture.name}) threw`).toBeNull();
      expect(elapsed, `seed ${seed} (${fixture.name}) took ${elapsed.toFixed(1)} ms`).toBeLessThan(BUDGET_MS);
    }
  });
});

describe('fuzz: hostile inputs', () => {
  const cases: Array<[string, () => string]> = [
    ['random bytes', () => Array.from({ length: 5000 }, (_, i) => String.fromCharCode((i * 2654435761) % 65536)).join('')],
    ['only braces', () => '{'.repeat(50000)],
    ['only closing braces', () => '}'.repeat(50000)],
    ['only parens', () => '('.repeat(50000)],
    ['directive soup', () => '#if\n#else\n#elif\n#endif\n#define\n#undef\n#include\n#extension\n#pragma\n#line\n#version\n'.repeat(500)],
    ['unterminated comment', () => '/*'.repeat(10000)],
    ['line continuations', () => '\\\n'.repeat(20000)],
    ['huge identifier', () => 'a'.repeat(500000)],
    ['huge number', () => `float x = ${'9'.repeat(10000)};`],
    ['recursive includes', () => '#extension GL_GOOGLE_include_directive : enable\n#include "self"\n'],
    ['macro that expands to itself via args', () => '#define F(x) x(x)\nF(F)'],
    ['empty', () => ''],
    ['single char', () => '#'],
  ];
  it.each(cases)('%s', (_name, make) => {
    const text = make();
    const started = performance.now();
    expect(() => analyze(text, { resolver: () => ({ id: 'self', text: '#include "self"\n' }) })).not.toThrow();
    expect(performance.now() - started).toBeLessThan(4000);
  });
});
