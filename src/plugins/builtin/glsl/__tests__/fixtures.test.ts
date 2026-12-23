import { describe, expect, it } from 'vitest';
import { analyze, lex, parse, printProgram, printTokens, structure, walk } from '../engine';
import { errorsOf, formatDiagnostic, listFixtures, optionsFor } from './helpers';

const valid = listFixtures('valid');
const invalid = listFixtures('invalid');

describe('fixture corpus', () => {
  it('has the required size', () => {
    expect(valid.length).toBeGreaterThanOrEqual(40);
    expect(invalid.length).toBeGreaterThanOrEqual(60);
  });
});

describe.each(valid)('valid fixture $name', (fixture) => {
  const options = optionsFor(fixture, 'valid');

  it('lexes and re-prints byte for byte', () => {
    expect(printTokens(lex(fixture.text).tokens)).toBe(fixture.text);
  });

  it('has no errors or warnings', () => {
    const result = analyze(fixture.text, options);
    expect(errorsOf(result).map((diagnostic) => `${formatDiagnostic(result, diagnostic)} ${diagnostic.message}`)).toEqual([]);
  });

  it('contains no error nodes and has consistent parent links and ranges', () => {
    const result = analyze(fixture.text, options);
    let nodes = 0;
    walk(result.ast, (node) => {
      nodes++;
      expect(node.kind).not.toBe('ErrorNode');
      expect(node.range.end).toBeGreaterThanOrEqual(node.range.start);
      for (const child of (node.kind === 'TranslationUnit' ? node.declarations : [])) {
        expect(child.parent).toBe(node);
      }
    });
    expect(nodes).toBeGreaterThan(10);
  });

  it('round-trips through the AST printer', () => {
    const first = analyze(fixture.text, options);
    const printed = printProgram(first.ast);
    const second = parse(printed, {
      target: { api: first.target.api, version: first.target.version, profile: first.target.profile, stage: first.target.stage, extensions: first.target.extensions },
    });
    expect(errorsOf(second).map((diagnostic) => diagnostic.code + diagnostic.message)).toEqual([]);
    expect(structure(second.ast)).toBe(structure(first.ast));
  });
});

function parseExpectations(text: string): string[] {
  const header = text.split('\n', 1)[0];
  const match = /^\/\/ EXPECT:\s*(.*)$/.exec(header);
  expect(match, 'fixture needs an // EXPECT: header').not.toBeNull();
  return (match?.[1] ?? '').split(/\s+/).filter(Boolean).sort();
}

describe.each(invalid)('invalid fixture $name', (fixture) => {
  const options = optionsFor(fixture, 'invalid');

  it('reports exactly the expected diagnostics', () => {
    const result = analyze(fixture.text, options);
    const actual = errorsOf(result)
      .filter((diagnostic) => diagnostic.fileId === 0)
      .map((diagnostic) => formatDiagnostic(result, diagnostic))
      .sort();
    expect(actual).toEqual(parseExpectations(fixture.text));
  });

  it('still lexes losslessly and never throws', () => {
    expect(printTokens(lex(fixture.text).tokens)).toBe(fixture.text);
    expect(() => analyze(fixture.text, options)).not.toThrow();
  });
});
