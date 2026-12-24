// Formatter: golden cases, plus idempotence and token preservation over the whole fixture corpus.
import { describe, expect, it } from 'vitest';
import { lex } from '../../engine';
import { applyEdits, format, formatOnType, formatRange, optionsFromEditorConfig } from '../../engine/service';
import type { FormatOptions } from '../../engine/service';
import { listFixtures } from '../helpers';

/** Token texts, comments included, white space ignored. */
const tokens = (text: string): string[] =>
  lex(text).tokens.flatMap((t) => [...(t.leading.match(/\/\/[^\n\r]*|\/\*[\s\S]*?(\*\/|$)/g) ?? []), t.text]);

const corpus = [...listFixtures('valid'), ...listFixtures('invalid')];
const styles: Array<[string, Partial<FormatOptions>]> = [
  ['allman', {}],
  ['kr, tabs, aligned', { braceStyle: 'kr', useTabs: true, alignConsecutiveAssignments: true }],
  ['stroustrup, narrow', { braceStyle: 'stroustrup', indentSize: 2, wrapWidth: 40, spacesInLayoutParens: true }],
];

describe.each(styles)('corpus formatting (%s)', (_style, options) => {
  it.each(corpus.map((f) => [f.name, f.text] as const))('%s: keeps the tokens and is idempotent', (_name, text) => {
    const once = format(text, options);
    expect(tokens(once)).toEqual(tokens(text));
    expect(format(once, options)).toBe(once);
  });
});

describe('golden formatting', () => {
  it.each([
    ['operators and commas', 'float a=b*(c+1.0),d=-e;', 'float a = b * (c + 1.0), d = -e;\n'],
    ['allman blocks', 'void main(){float a=1.0;}', 'void main()\n{\n    float a = 1.0;\n}\n'],
    ['if else', 'void f(){if(a){b();}else{c();}}', 'void f()\n{\n    if (a)\n    {\n        b();\n    }\n    else\n    {\n        c();\n    }\n}\n'],
    ['for header stays on one line', 'void f(){for(int i=0;i<4;++i){}}', 'void f()\n{\n    for (int i = 0; i < 4; ++i)\n    { }\n}\n'],
    ['layout', 'layout ( location=0 ) in vec3 p ;', 'layout(location = 0) in vec3 p;\n'],
    ['unary minus and ternary', 'float a=x>0?-x:+x;', 'float a = x > 0 ? -x : +x;\n'],
    ['never merges tokens', 'float a = - -x + + +y;', 'float a = - -x + + +y;\n'],
    ['block with instance', 'uniform B{float x;}b;', 'uniform B\n{\n    float x;\n} b;\n'],
    ['preprocessor at column 0', 'void f()\n{\n    #ifdef A\n    g();\n    #endif\n}\n', 'void f()\n{\n#ifdef A\n    g();\n#endif\n}\n'],
    ['comments survive', 'int a; // trailing\n  /* block */\nint b;\n', 'int a; // trailing\n/* block */\nint b;\n'],
    ['blank lines are limited', 'int a;\n\n\n\nint b;\n', 'int a;\n\nint b;\n'],
    ['continuation lines', 'float a = b +\nc;\n', 'float a = b +\n    c;\n'],
  ])('%s', (_name, source, expected) => {
    expect(format(source)).toBe(expected);
  });

  it('supports K&R and stroustrup braces', () => {
    const source = 'void f(){if(a){}else{b();}}';
    expect(format(source, { braceStyle: 'kr' })).toBe('void f() {\n    if (a) { } else {\n        b();\n    }\n}\n');
    expect(format(source, { braceStyle: 'stroustrup' })).toBe('void f()\n{\n    if (a) { }\n    else {\n        b();\n    }\n}\n');
  });

  it('keeps CRLF line endings', () => {
    expect(format('int a;\r\nint b;\r\n')).toBe('int a;\r\nint b;\r\n');
  });

  it('formats only the requested range', () => {
    const source = 'int  a=1;\nint  b=2;\n';
    expect(applyEdits(source, formatRange(source, { start: 10, end: 12 }))).toBe('int  a=1;\nint b = 2;\n');
  });

  it('formats the block closed by a typed brace and the line finished by ;', () => {
    const block = 'int  k;\nvoid f(){\nx( 1 );}';
    expect(applyEdits(block, formatOnType(block, block.length, '}'))).toBe('int  k;\nvoid f()\n{\n    x(1);\n}');
    const line = 'int  k;\nint  z=1;';
    expect(applyEdits(line, formatOnType(line, line.length, ';'))).toBe('int  k;\nint z = 1;');
  });

  it('reads .editorconfig values', () => {
    expect(optionsFromEditorConfig({ indent_style: 'tab', indent_size: '8', insert_final_newline: 'false', max_line_length: '100' })).toEqual({ useTabs: true, indentSize: 8, insertFinalNewline: false, wrapWidth: 100 });
  });
});
