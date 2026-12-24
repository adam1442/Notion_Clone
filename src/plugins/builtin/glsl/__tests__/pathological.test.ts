import { describe, expect, it } from 'vitest';
import { analyzeSemantics, format, semanticTokens } from '../engine/service';

// Inputs no human writes but a generator, a merge accident or a hostile file can: they must not throw or explode.
const HEADER = '#version 450\n';
const n = 20_000;
const CASES: Record<string, string> = {
  'nested blocks': `${HEADER}void main(){${'{'.repeat(n)}${'}'.repeat(n)}}\n`,
  'chained ternaries': `${HEADER}void main(){ float a=${'true?1.0:'.repeat(n)}1.0; }\n`,
  'nested structs': `${HEADER}${'struct S{'.repeat(5000)}float x;${'}a;'.repeat(5000)}\n`,
  'parenthesised #if': `${HEADER}#if ${'('.repeat(n)}1${')'.repeat(n)}\n#endif\n`,
  'prefix operators in #if': `${HEADER}#if ${'!'.repeat(n)}1\n#endif\n`,
  'mutually recursive macros': `${HEADER}#define A B B\n#define B A A\nvoid main(){ float a = A; }\n`,
  'NUL and lone surrogates': `${HEADER}void main(){ \0 float a\0 = \ud800 1.0; }\r\n\r// x\n`,
  'unterminated comment': `${HEADER}/* never closed\nvoid main(){`,
};

describe('pathological shaders', () => {
  it.each(Object.entries(CASES))('%s', (_name, text) => {
    const model = analyzeSemantics(text, { documentKey: 'C:/a.frag' });
    expect(model.diagnostics.length).toBeLessThanOrEqual(6000);
    semanticTokens(model);
    // Formatting must stay proportional to the input.
    expect(format(text).length).toBeLessThan(text.length * 300 + 1000);
  }, 30_000);
});
