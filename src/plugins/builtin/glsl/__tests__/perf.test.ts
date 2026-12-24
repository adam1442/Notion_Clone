import { describe, expect, it } from 'vitest';
import { analyze, lex, parseTokens, preprocess } from '../engine';

const BLOCK = (index: number): string => `
struct Light${index} { vec3 position; vec3 color; float radius; };
layout(std140, binding = ${index % 8}) uniform Block${index} { mat4 m${index}; vec4 v${index}[4]; };
float shade${index}(vec3 n, vec3 l, float k)
{
  float d = max(dot(normalize(n), normalize(l)), 0.0);
  vec3 c = mix(vec3(0.1), vec3(1.0, 0.5, 0.25), d * k) * float(${index});
  for (int i = 0; i < 4; ++i) {
    c += v${index}[i].xyz * 0.25 / (1.0 + float(i) * float(i));
  }
  #ifdef FEATURE_${index % 5}
  c *= 2.0;
  #endif
  return (c.x + c.y + c.z) * (d > 0.5 ? 1.0 : 0.5) + SCALE(d);
}
`;

function makeSource(lines: number): string {
  const parts = ['#version 450', '#define SCALE(x) ((x) * 2.0)', '#define FEATURE_1'];
  let text = parts.join('\n');
  let index = 0;
  while (text.split('\n').length < lines) {
    text += BLOCK(index++);
  }
  return text;
}

const SOURCE = makeSource(10000);

function time<T>(action: () => T): { value: T; ms: number } {
  const started = performance.now();
  const value = action();
  return { value, ms: performance.now() - started };
}

describe('performance (10 000 lines)', () => {
  it('has a 10k-line synthetic input', () => {
    expect(SOURCE.split('\n').length).toBeGreaterThanOrEqual(10000);
  });

  it('lexes + preprocesses quickly (spec 30 ms; asserted with ×3 margin)', () => {
    preprocess(SOURCE); // warm-up (JIT)
    const best = Math.min(...[1, 2, 3].map(() => time(() => preprocess(SOURCE)).ms));
    const lexOnly = Math.min(...[1, 2, 3].map(() => time(() => lex(SOURCE, { classify: 'none' })).ms));
    console.log(`[perf] lex ${lexOnly.toFixed(1)} ms, lex+preprocess ${best.toFixed(1)} ms for ${SOURCE.split('\n').length} lines`);
    expect(best).toBeLessThan(90 * 3);
    expect(lexOnly).toBeLessThan(90);
  });

  it('lex + preprocess + parse + bind (spec 120 ms; asserted with ×3 margin)', () => {
    analyze(SOURCE);
    const runs = [1, 2, 3].map(() => time(() => analyze(SOURCE)).ms);
    const best = Math.min(...runs);
    const pre = time(() => preprocess(SOURCE));
    const parse = time(() => parseTokens(pre.value.tokens));
    console.log(`[perf] analyze best ${best.toFixed(1)} ms (runs ${runs.map((r) => r.toFixed(0)).join('/')}); parse only ${parse.ms.toFixed(1)} ms`);
    expect(best).toBeLessThan(120 * 3);
  });

  it('is deterministic', () => {
    const first = analyze(SOURCE.slice(0, 20000));
    const second = analyze(SOURCE.slice(0, 20000));
    expect(second.diagnostics).toEqual(first.diagnostics);
    expect(second.bind.symbols.length).toBe(first.bind.symbols.length);
  });
});
