// Every service on truncated and mangled input: no throw, bounded time. Plus performance budgets on large files.
import { describe, expect, it } from 'vitest';
import * as service from '../../engine/service';
import { listFixtures, optionsFor } from '../helpers';

/** Deterministic pseudo random numbers (failures must be reproducible). */
function random(seed: number): () => number {
  let state = seed;
  return () => (state = (Math.imul(state, 1103515245) + 12345) >>> 0) / 0x100000000;
}

function exercise(model: service.SemanticModel, offset: number): void {
  service.completionsAt(model, offset);
  service.hoverAt(model, offset);
  service.signatureAt(model, offset);
  service.definitionAt(model, offset);
  service.typeDefinitionAt(model, offset);
  service.referencesAt(model, offset);
  service.documentHighlights(model, offset);
  service.renameAt(model, offset, 'renamed');
  service.callHierarchy(model, offset);
  service.selectionRanges(model, offset);
  service.codeActions(model, { start: offset, end: offset + 6 });
  service.formatOnType(model.text, offset, '}');
}

function wholeDocument(model: service.SemanticModel): void {
  service.semanticTokens(model);
  service.inlayHints(model);
  service.colors(model);
  service.documentSymbols(model);
  service.foldingRanges(model);
  service.inactiveRanges(model);
  service.analyzeProgram([model]);
  service.format(model.text);
}

describe('random truncations and mutations', () => {
  it.each(listFixtures('valid').map((f) => [f.name, f] as const))('%s', (_name, fixture) => {
    const next = random(fixture.text.length);
    const options = optionsFor(fixture, 'valid');
    const started = Date.now();
    for (let round = 0; round < 6; round++) {
      const cut = Math.floor(next() * fixture.text.length);
      const garbage = ['', '.', '(', '{', 'layout(', '#', '/*', '"', 'vec3 v = ', '[', 'سلام 😀', '#define A(x) A(x)\n'][Math.floor(next() * 12)];
      const text = round % 2 ? fixture.text.slice(0, cut) + garbage : fixture.text.slice(0, cut) + garbage + fixture.text.slice(cut + Math.floor(next() * 20));
      const model = service.analyzeSemantics(text, options);
      exercise(model, Math.min(text.length, cut + garbage.length));
      exercise(model, Math.floor(next() * text.length));
      wholeDocument(model);
    }
    expect(Date.now() - started).toBeLessThan(8000);
  }, 20000);
});

function synthetic(lines: number): string {
  const parts = ['#version 460 core', 'out vec4 color;', 'uniform float uTime;'];
  for (let i = 0; parts.length < lines - 12; i++) {
    parts.push(
      `struct S${i} { vec3 a; float b; };`,
      `uniform sampler2D tex${i};`,
      `float f${i}(float x, vec3 v) {`,
      `  S${i} s = S${i}(v, x);`,
      `  float total = s.b * sin(uTime + x);`,
      `  for (int k = 0; k < 4; k++) {`,
      `    total += texture(tex${i}, s.a.xy * float(k)).r;`,
      `  }`,
      `  return clamp(total, 0.0, 1.0);`,
      `}`,
    );
  }
  parts.push('void main() {', '  color = vec4(f0(1.0, vec3(1.0)));', '  ', '}');
  return parts.join('\n');
}

const best = (run: () => void, rounds = 3): number => {
  let time = Infinity;
  for (let i = 0; i < rounds; i++) {
    const start = performance.now();
    run();
    time = Math.min(time, performance.now() - start);
  }
  return time;
};

describe('performance budgets (asserted with a ×3 margin for CI machines)', () => {
  const text = synthetic(5000);
  const offset = text.lastIndexOf('  \n}') + 2;

  it('completes on a 5 000 line document', () => {
    let model = service.analyzeSemantics(text);
    const cold = best(() => {
      model = service.analyzeSemantics(text);
      service.completionsAt(model, offset);
    });
    const warm = best(() => service.completionsAt(model, offset), 5);
    console.log(`[perf] 5k lines: analyse + first completion ${cold.toFixed(0)} ms, warm completion ${warm.toFixed(1)} ms`);
    expect(warm).toBeLessThan(90);
    expect(cold).toBeLessThan(1000);
    expect(service.completionsAt(model, offset).items.length).toBeGreaterThan(100);
  });

  it('serves tokens, hover, hints and outline', () => {
    const model = service.analyzeSemantics(text);
    const tokens = best(() => service.semanticTokens(model));
    const hover = best(() => service.hoverAt(model, text.lastIndexOf('f0(')));
    const hints = best(() => service.inlayHints(model));
    const outline = best(() => service.documentSymbols(model));
    console.log(`[perf] 5k lines: tokens ${tokens.toFixed(0)} ms, hover ${hover.toFixed(1)} ms, hints ${hints.toFixed(0)} ms, outline ${outline.toFixed(0)} ms`);
    expect(tokens).toBeLessThan(600);
    expect(hover).toBeLessThan(150);
    expect(hints).toBeLessThan(300);
    expect(outline).toBeLessThan(300);
  });

  it('formats 10 000 lines', () => {
    const big = synthetic(10000);
    const time = best(() => service.format(big));
    console.log(`[perf] format 10k lines ${time.toFixed(0)} ms`);
    expect(time).toBeLessThan(450);
  });
});
