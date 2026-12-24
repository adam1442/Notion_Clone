import { describe, expect, it } from 'vitest';
import { defaultTarget, keywordStatus, lex, lexFragment, printTokens, reservedNameKind, splitTrivia } from '../engine';
import type { ShaderTarget } from '../engine';

function kinds(source: string): string[] {
  return lex(source).tokens.map((token) => token.kind);
}

function texts(source: string): string[] {
  return lex(source)
    .tokens.filter((token) => token.kind !== 'eof')
    .map((token) => token.text);
}

describe('lexer: literals', () => {
  const GOOD: Array<[string, 'int' | 'float', number, string]> = [
    ['0', 'int', 0, ''],
    ['7', 'int', 7, ''],
    ['42u', 'int', 42, 'u'],
    ['42U', 'int', 42, 'U'],
    ['0x1F', 'int', 31, ''],
    ['0XfF', 'int', 255, ''],
    ['0xFFu', 'int', 255, 'u'],
    ['017', 'int', 15, ''],
    ['0777u', 'int', 511, 'u'],
    ['4294967295u', 'int', 4294967295, 'u'],
    ['5l', 'int', 5, 'l'],
    ['5L', 'int', 5, 'L'],
    ['5ul', 'int', 5, 'ul'],
    ['5UL', 'int', 5, 'UL'],
    ['1.', 'float', 1, ''],
    ['.5', 'float', 0.5, ''],
    ['1.5', 'float', 1.5, ''],
    ['1e3', 'float', 1000, ''],
    ['1e-3', 'float', 0.001, ''],
    ['1.5E+2', 'float', 150, ''],
    ['.25e1', 'float', 2.5, ''],
    ['1.0f', 'float', 1, 'f'],
    ['1.0F', 'float', 1, 'F'],
    ['1e2f', 'float', 100, 'f'],
    ['2.5lf', 'float', 2.5, 'lf'],
    ['2.5LF', 'float', 2.5, 'LF'],
    ['0.5hf', 'float', 0.5, 'hf'],
    ['0.5HF', 'float', 0.5, 'HF'],
  ];
  it.each(GOOD)('%s lexes as %s', (source, kind, value, suffix) => {
    const result = lex(source);
    expect(result.diagnostics).toEqual([]);
    expect(result.tokens).toHaveLength(2);
    expect(result.tokens[0].kind).toBe(kind);
    expect(result.tokens[0].value).toBe(value);
    expect(result.tokens[0].suffix).toBe(suffix);
  });

  const BAD = ['0x', '0xg', '09', '078', '1e', '1e+', '1lu', '1.0Lf', '1.0q', '1.0f2', '2f', '12abc', '0x1zz'];
  it.each(BAD)('%s is a malformed number', (source) => {
    const result = lex(source);
    expect(result.tokens[0].kind).toBe('error');
    expect(result.diagnostics.map((d) => d.code)).toContain('GLSL1005');
  });

  it('keeps integers beyond 2^53 exact as bigint', () => {
    const token = lex('0xFFFFFFFFFFFFFFFFul').tokens[0];
    expect(token.value).toBe(0xffffffffffffffffn);
  });

  it('flags integers that do not fit', () => {
    expect(lex('4294967296').diagnostics.map((d) => d.code)).toEqual(['GLSL1006']);
    expect(lex('4294967296ul').diagnostics).toEqual([]);
    expect(lex('18446744073709551616ul').diagnostics.map((d) => d.code)).toEqual(['GLSL1006']);
  });

  it('lexes true/false as bool literals', () => {
    const tokens = lex('true false truex').tokens;
    expect(tokens.map((token) => token.kind)).toEqual(['bool', 'bool', 'identifier', 'eof']);
    expect(tokens[0].value).toBe(1);
    expect(tokens[1].value).toBe(0);
  });
});

describe('lexer: operators and punctuation', () => {
  const OPS = ['+', '-', '*', '/', '%', '<', '>', '=', '!', '~', '&', '|', '^', '?', ':', ';', ',', '.', '(', ')', '[', ']', '{', '}', '++', '--', '<<', '>>', '<=', '>=', '==', '!=', '&&', '||', '^^', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>='];
  it.each(OPS)('%s is one punctuation token', (op) => {
    const tokens = lex(op).tokens;
    expect(tokens).toHaveLength(2);
    expect(tokens[0].kind).toBe('punct');
    expect(tokens[0].text).toBe(op);
  });

  it.each([
    ['a<<=b', ['a', '<<=', 'b']],
    ['a<<b', ['a', '<<', 'b']],
    ['a<<<b', ['a', '<<', '<', 'b']],
    ['a+++b', ['a', '++', '+', 'b']],
    ['a&&&b', ['a', '&&', '&', 'b']],
    ['a^^b', ['a', '^^', 'b']],
    ['x>>=1', ['x', '>>=', '1']],
    ['a.b.c', ['a', '.', 'b', '.', 'c']],
    ['a.5', ['a', '.5']],
    ['v.x1', ['v', '.', 'x1']],
  ])('maximal munch: %s', (source, expected) => {
    expect(texts(source)).toEqual(expected);
  });
});

describe('lexer: trivia', () => {
  it('keeps whitespace and comments as leading trivia', () => {
    const tokens = lex('  /* a */ x // end\n y').tokens;
    expect(tokens[0].leading).toBe('  /* a */ ');
    expect(tokens[1].leading).toBe(' // end\n ');
    expect(printTokens(tokens)).toBe('  /* a */ x // end\n y');
  });

  it('splits trivia into structured pieces', () => {
    const pieces = splitTrivia(' /* a */\t// line \\\ncontinued\n\\\n', 10);
    expect(pieces.map((piece) => piece.kind)).toEqual(['whitespace', 'blockComment', 'whitespace', 'lineComment', 'newline', 'continuation']);
    expect(pieces[1].start).toBe(11);
    expect(pieces.map((piece) => piece.text).join('')).toBe(' /* a */\t// line \\\ncontinued\n\\\n');
  });

  it('continues a line comment over a backslash-newline', () => {
    const tokens = lex('// one \\\n still comment\nx').tokens;
    expect(tokens[0].text).toBe('x');
  });

  it('handles line continuations between tokens', () => {
    expect(texts('a \\\n b')).toEqual(['a', 'b']);
    expect(texts('a \\\r\n b')).toEqual(['a', 'b']);
  });

  it('reports an unterminated block comment at its opening and recovers at EOF', () => {
    const result = lex('x /* never\nends');
    expect(result.diagnostics.map((d) => [d.code, d.range.start, d.range.end])).toEqual([['GLSL1002', 2, 4]]);
    expect(result.tokens.map((token) => token.kind)).toEqual(['identifier', 'eof']);
  });

  it.each(['\r\n', '\n', '\r'])('round-trips with newline %j', (eol) => {
    const source = `#version 450${eol}// c${eol}void main() { /* x${eol}y */ }${eol}`;
    expect(printTokens(lex(source).tokens)).toBe(source);
  });
});

describe('lexer: directives', () => {
  it('turns a directive line into one token with children', () => {
    const tokens = lex('#define SQR(x) ((x)*(x))\nfloat a;').tokens;
    expect(tokens[0].kind).toBe('directive');
    expect(tokens[0].directiveName).toBe('define');
    expect(tokens[0].text).toBe('#define SQR(x) ((x)*(x))');
    expect(tokens[0].children?.map((child) => child.text).slice(0, 4)).toEqual(['define', 'SQR', '(', 'x']);
    expect(tokens[1].text).toBe('float');
  });

  it('accepts whitespace between # and the name, and a null directive', () => {
    const tokens = lex('  #  if 1\n#\n').tokens;
    expect(tokens[0].directiveName).toBe('if');
    expect(tokens[1].directiveName).toBe('');
  });

  it('folds line continuations into the directive', () => {
    const tokens = lex('#define A \\\n  1 + \\\n  2\nx').tokens;
    expect(tokens[0].children?.map((child) => child.text)).toEqual(['define', 'A', '1', '+', '2']);
    expect(tokens[1].text).toBe('x');
  });

  it('treats # that is not first on its line as punctuation', () => {
    expect(kinds('a # b')).toEqual(['identifier', 'punct', 'identifier', 'eof']);
    expect(kinds('a ## b')).toEqual(['identifier', 'punct', 'identifier', 'eof']);
  });

  it('recognises a directive after a block comment on the same line', () => {
    expect(lex('/* c */ #define X 1\n').tokens[0].kind).toBe('directive');
  });

  it('does not see directives inside comments', () => {
    expect(kinds('// #define X\n/* #define Y */ z')).toEqual(['identifier', 'eof']);
  });

  it('keeps strings (include paths) as tokens only inside directives', () => {
    const directive = lex('#include "a/b.glsl"\n').tokens[0];
    expect(directive.children?.[1].kind).toBe('string');
    expect(lex('"x"').tokens[0].kind).toBe('error');
  });

  it('does not report characters that are legal in #error text', () => {
    expect(lex("#error don't do that\n").diagnostics).toEqual([]);
  });
});

describe('lexer: recovery', () => {
  it.each(['@', '$', '`', '\\', '"', "'", 'é', 'ر', '😀'])('turns %s into an error token and continues', (char) => {
    const result = lex(`a ${char} b`);
    expect(result.tokens.map((token) => token.kind)).toEqual(['identifier', 'error', 'identifier', 'eof']);
    expect(result.diagnostics.map((d) => d.code)).toEqual(['GLSL1001']);
  });

  it('never throws on arbitrary bytes', () => {
    const noise = Array.from({ length: 2000 }, (_, index) => String.fromCharCode((index * 7919) % 65536)).join('');
    expect(() => lex(noise)).not.toThrow();
    expect(printTokens(lex(noise).tokens)).toBe(noise);
  });

  it('lexes fragments for token pasting', () => {
    expect(lexFragment('ab12', 0).tokens).toHaveLength(1);
    expect(lexFragment('1.5', 0).clean).toBe(true);
    expect(lexFragment('+ +', 0).tokens).toHaveLength(2);
    expect(lexFragment('1abc', 0).clean).toBe(false);
  });
});

describe('keywords by version, profile and extension', () => {
  const target = (version: number, extra: Partial<ShaderTarget> = {}): ShaderTarget => ({ ...defaultTarget(), version, profile: version >= 150 ? 'core' : 'compatibility', ...extra });
  const es = (version: number): ShaderTarget => ({ ...defaultTarget(), api: 'opengles', profile: 'es', version });
  const withExtension = (base: ShaderTarget, name: string): ShaderTarget => ({ ...base, extensions: new Map([[name, 'enable' as const]]) });

  const ROWS: Array<[string, ShaderTarget, 'keyword' | 'reserved' | 'identifier']> = [
    ['vec3', target(110), 'keyword'],
    ['uint', target(120), 'identifier'],
    ['uint', target(130), 'keyword'],
    ['uvec2', target(120), 'identifier'],
    ['sample', target(330), 'identifier'],
    ['sample', target(400), 'keyword'],
    ['sample', es(310), 'identifier'],
    ['sample', es(320), 'keyword'],
    ['double', target(330), 'reserved'],
    ['double', target(400), 'keyword'],
    ['double', es(320), 'reserved'],
    ['dvec3', target(450), 'keyword'],
    ['attribute', target(110), 'keyword'],
    ['attribute', es(100), 'keyword'],
    ['attribute', es(300), 'identifier'],
    ['varying', es(300), 'identifier'],
    ['layout', target(120), 'identifier'],
    ['layout', target(330), 'keyword'],
    ['layout', es(300), 'keyword'],
    ['layout', es(100), 'identifier'],
    ['buffer', target(420), 'identifier'],
    ['buffer', target(430), 'keyword'],
    ['buffer', es(300), 'identifier'],
    ['buffer', es(310), 'keyword'],
    ['shared', target(430), 'keyword'],
    ['patch', target(330), 'identifier'],
    ['patch', target(400), 'keyword'],
    ['switch', target(120), 'identifier'],
    ['switch', target(130), 'keyword'],
    ['noperspective', target(130), 'keyword'],
    ['noperspective', es(320), 'identifier'],
    ['highp', es(100), 'keyword'],
    ['highp', target(120), 'identifier'],
    ['highp', target(130), 'keyword'],
    ['coherent', target(410), 'identifier'],
    ['coherent', target(420), 'keyword'],
    ['image2D', target(410), 'identifier'],
    ['image2D', target(420), 'keyword'],
    ['image2D', es(310), 'keyword'],
    ['imageBuffer', es(310), 'identifier'],
    ['imageBuffer', es(320), 'keyword'],
    ['sampler2DShadow', es(100), 'identifier'],
    ['sampler2DShadow', es(300), 'keyword'],
    ['sampler3D', es(100), 'identifier'],
    ['sampler3D', es(300), 'keyword'],
    ['sampler2DRect', target(130), 'identifier'],
    ['sampler2DRect', target(140), 'keyword'],
    ['samplerCubeArray', target(330), 'identifier'],
    ['samplerCubeArray', target(400), 'keyword'],
    ['atomic_uint', target(410), 'identifier'],
    ['atomic_uint', target(420), 'keyword'],
    ['mat2x3', target(110), 'identifier'],
    ['mat2x3', target(120), 'keyword'],
    ['class', target(450), 'reserved'],
    ['union', es(100), 'reserved'],
    ['goto', target(110), 'reserved'],
    ['sizeof', target(460), 'reserved'],
    ['texture2D', target(450), 'identifier'],
    ['texture2D', target(450, { api: 'vulkan' }), 'keyword'],
    ['subpassInput', target(450, { api: 'vulkan' }), 'keyword'],
    ['subpassInput', target(450), 'identifier'],
    ['sampler', target(450, { api: 'vulkan' }), 'keyword'],
    ['sampler', target(450), 'identifier'],
    ['texture2D', withExtension(target(450), 'GL_KHR_vulkan_glsl'), 'keyword'],
    ['float16_t', target(450), 'identifier'],
    ['float16_t', withExtension(target(450), 'GL_EXT_shader_explicit_arithmetic_types'), 'keyword'],
    ['float16_t', withExtension(target(450), 'GL_AMD_gpu_shader_half_float'), 'keyword'],
    ['int8_t', withExtension(target(450), 'GL_EXT_shader_explicit_arithmetic_types_int8'), 'keyword'],
    ['uint64_t', withExtension(target(450), 'GL_ARB_gpu_shader_int64'), 'keyword'],
    ['i64vec3', withExtension(target(450), 'GL_ARB_gpu_shader_int64'), 'keyword'],
    ['uint64_t', withExtension(target(450), 'GL_ARB_gpu_shader_fp64'), 'identifier'],
    ['rayPayloadEXT', target(460), 'identifier'],
    ['rayPayloadEXT', withExtension(target(460), 'GL_EXT_ray_tracing'), 'keyword'],
    ['accelerationStructureEXT', withExtension(target(460), 'GL_EXT_ray_query'), 'keyword'],
    ['rayQueryEXT', withExtension(target(460), 'GL_EXT_ray_query'), 'keyword'],
    ['taskPayloadSharedEXT', withExtension(target(450), 'GL_EXT_mesh_shader'), 'keyword'],
    ['perprimitiveNV', withExtension(target(450), 'GL_NV_mesh_shader'), 'keyword'],
    ['nonuniformEXT', withExtension(target(450), 'GL_EXT_nonuniform_qualifier'), 'keyword'],
    ['demote', withExtension(target(450), 'GL_EXT_demote_to_helper_invocation'), 'keyword'],
    ['terminateInvocation', target(450), 'identifier'],
    ['samplerExternalOES', withExtension(es(300), 'GL_OES_EGL_image_external_essl3'), 'keyword'],
    ['float16_t', { ...withExtension(target(450), 'GL_EXT_shader_explicit_arithmetic_types'), extensions: new Map([['GL_EXT_shader_explicit_arithmetic_types', 'disable' as const]]) }, 'identifier'],
  ];
  it.each(ROWS.map(([word, tgt, expected], index) => [index, word, `${tgt.api} ${tgt.version}${tgt.extensions.size ? ' +ext' : ''}`, expected, tgt] as const))('#%i %s @ %s → %s', (_index, word, _label, expected, tgt) => {
    expect(keywordStatus(word, tgt)).toBe(expected);
  });

  it('classifies while lexing when a target is given', () => {
    const tokens = lex('sample uint', { classify: target(330) }).tokens;
    expect(tokens.map((token) => token.kind)).toEqual(['identifier', 'keyword', 'eof']);
    const all = lex('sample uint').tokens;
    expect(all.map((token) => token.kind)).toEqual(['keyword', 'keyword', 'eof']);
  });

  it.each([
    ['gl_Position', 'gl-prefix'],
    ['gl_', 'gl-prefix'],
    ['my__name', 'double-underscore'],
    ['__x', 'double-underscore'],
    ['regular_name', null],
    ['glFoo', null],
    ['a_b', null],
  ])('reserved name check %s', (name, kind) => {
    expect(reservedNameKind(name)).toBe(kind);
  });
});
