import { describe, expect, it } from 'vitest';
import { analyze, lex, printTokens, SourceMap, SourceText } from '../engine';

const SAMPLES: Array<[string, string]> = [
  ['LF', 'a\nbb\nccc\n'],
  ['CRLF', 'a\r\nbb\r\nccc\r\n'],
  ['CR', 'a\rbb\rccc\r'],
  ['mixed', 'a\r\nbb\nccc\rdddd'],
  ['empty', ''],
  ['only newlines', '\n\n\r\n'],
  ['emoji', 'x😀y\n😀😀\n'],
  ['persian', 'سلام دنیا\nرنگ = ۱.۰\n'],
];

describe('SourceText', () => {
  it.each(SAMPLES)('%s: positionAt/offsetAt are inverse for every offset', (_name, text) => {
    const source = new SourceText(text);
    for (let offset = 0; offset <= text.length; offset++) {
      const insideCrlf = text.charCodeAt(offset - 1) === 13 && text.charCodeAt(offset) === 10;
      if (insideCrlf) {
        continue; // between CR and LF there is no addressable column
      }
      const position = source.positionAt(offset);
      expect(source.offsetAt(position.line, position.column), `offset ${offset}`).toBe(offset);
    }
  });

  it('counts lines for every terminator kind', () => {
    expect(new SourceText('a\nb\nc').lineCount).toBe(3);
    expect(new SourceText('a\r\nb\r\nc').lineCount).toBe(3);
    expect(new SourceText('a\rb\rc').lineCount).toBe(3);
    expect(new SourceText('a\r\n\r\nb').lineCount).toBe(3);
    expect(new SourceText('').lineCount).toBe(1);
  });

  it('measures columns in UTF-16 units (emoji = 2)', () => {
    const source = new SourceText('x😀y');
    expect(source.positionAt(3)).toEqual({ line: 0, column: 3 });
    expect(source.offsetAt(0, 3)).toBe(3);
    expect(source.snapToCodePoint(2)).toBe(1);
    expect(source.snapToCodePoint(3)).toBe(3);
  });

  it('clamps out-of-range lookups', () => {
    const source = new SourceText('ab\ncd');
    expect(source.positionAt(-5)).toEqual({ line: 0, column: 0 });
    expect(source.positionAt(999)).toEqual({ line: 1, column: 2 });
    expect(source.offsetAt(0, 99)).toBe(2);
    expect(source.offsetAt(99, 0)).toBe(5);
    expect(source.offsetAt(-1, 0)).toBe(0);
  });

  it('finds lines in a large file quickly (binary search)', () => {
    const text = Array.from({ length: 50000 }, (_, index) => `line ${index}`).join('\n');
    const source = new SourceText(text);
    const started = performance.now();
    for (let index = 0; index < 20000; index++) {
      source.lineAt((index * 7919) % text.length);
    }
    expect(performance.now() - started).toBeLessThan(200);
    expect(source.lineAt(text.length)).toBe(49999);
  });

  it('treats a BOM as invisible trivia and keeps offsets verbatim', () => {
    const text = '\uFEFF#version 450\nvoid main() {}\n';
    const tokens = lex(text).tokens;
    expect(printTokens(tokens)).toBe(text);
    const result = analyze(text);
    expect(result.pre.version.declared).toBe(true);
    expect(result.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  });
});

describe('positions with Persian and emoji text', () => {
  const text = '#version 450\n// این یک توضیح است 😀 سلام\nfloat کد;\nfloat after = 1.0; /* ۱۲۳ 🌟 */ float last;\n';

  it('keeps token offsets exact after non-BMP/RTL comments', () => {
    const result = analyze(text);
    const names = result.bind.symbols.filter((symbol) => symbol.name === 'after' || symbol.name === 'last');
    expect(names.map((symbol) => text.slice(symbol.nameRange.start, symbol.nameRange.end))).toEqual(['after', 'last']);
    const afterLine = result.source.positionAt(text.indexOf('after'));
    expect(afterLine.line).toBe(3);
  });

  it('reports a Persian letter in code at its exact UTF-16 range', () => {
    const result = analyze(text);
    const error = result.diagnostics.find((d) => d.code === 'GLSL1001');
    expect(error).toBeDefined();
    expect(text.slice(error!.range.start, error!.range.end)).toBe('ک');
  });

  it('never splits a surrogate pair in an error token', () => {
    const emoji = 'float a = 1.0 😀;';
    const error = lex(emoji).tokens.find((token) => token.kind === 'error');
    expect(error?.text).toBe('😀');
    expect(error!.end - error!.start).toBe(2);
  });
});

describe('SourceMap', () => {
  it('deduplicates files by key and walks the include chain', () => {
    const map = new SourceMap();
    const main = map.addFile('main', 'x', null);
    const a = map.addFile('a', 'y', { fileId: main.id, range: { start: 0, end: 1 } });
    const b = map.addFile('b', 'z', { fileId: a.id, range: { start: 0, end: 1 } });
    expect(map.addFile('a', 'ignored', null)).toBe(a);
    expect(map.includeChain(b.id)).toEqual([main.id, a.id, b.id]);
    expect(map.fileIdOf('b')).toBe(b.id);
  });
});
