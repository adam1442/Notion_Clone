import { describe, expect, it } from 'vitest';
import { AnalysisCache, analyze } from '../engine';
import type { GlslSymbol } from '../engine';

const V = '#version 450\n';

function symbolsNamed(source: string, name: string): GlslSymbol[] {
  return analyze(source).bind.symbols.filter((symbol) => symbol.name === name);
}

function codesOf(source: string): string[] {
  return analyze(source)
    .diagnostics.filter((d) => d.severity !== 'hint')
    .map((d) => d.code);
}

describe('scopes and declarations', () => {
  it('creates global, function, block and for scopes', () => {
    const result = analyze(`${V}void main() { { int a; } for (int i = 0; i < 1; ++i) { int b; } }\n`);
    expect(result.bind.scopes.map((scope) => scope.kind)).toEqual(['global', 'function', 'block', 'for', 'block']);
  });

  it('resolves names to the innermost declaration and records shadowing', () => {
    const source = `${V}float x;\nvoid main() { float x = 1.0; { float x = 2.0; x; } x; }\n`;
    const result = analyze(source);
    const [global, outer, inner] = result.bind.symbols.filter((symbol) => symbol.name === 'x');
    expect(outer.shadows).toBe(global);
    expect(inner.shadows).toBe(outer);
    expect(inner.references).toHaveLength(1);
    expect(outer.references).toHaveLength(1);
    expect(global.references).toHaveLength(0);
  });

  it('starts the scope of a name after its initializer', () => {
    const source = `${V}float x = 1.0;\nvoid main() { float x = x + 1.0; }\n`;
    const result = analyze(source);
    const [global, local] = result.bind.symbols.filter((symbol) => symbol.name === 'x');
    expect(global.references).toHaveLength(1);
    expect(local.references).toHaveLength(0);
  });

  it('shares the parameter scope with the function body', () => {
    expect(codesOf(`${V}void f(int a) { int a; }\n`)).toEqual(['GLSL2001']);
    expect(codesOf(`${V}void f(int a) { { int a; } }\n`)).toEqual([]);
  });

  it('declares kinds: constant, parameter, struct, member, block', () => {
    const result = analyze(`${V}const int K = 1;\nstruct S { float m; };\nuniform B { float f; } inst;\nvoid fn(int p) {}\n`);
    const kinds = Object.fromEntries(result.bind.symbols.map((symbol) => [symbol.name, symbol.kind]));
    expect(kinds).toMatchObject({ K: 'constant', S: 'struct', m: 'structMember', B: 'interfaceBlock', inst: 'variable', f: 'structMember', fn: 'function', p: 'parameter' });
    expect(result.bind.globalScope.symbols.has('f')).toBe(false);
  });

  it('puts the members of an unnamed block into the enclosing scope', () => {
    const source = `${V}uniform Globals { vec4 tint; float scale; };\nvoid main() { vec4 c = tint * scale; }\n`;
    const result = analyze(source);
    const tint = result.bind.globalScope.symbols.get('tint');
    expect(tint?.kind).toBe('blockMember');
    expect(tint?.parent?.name).toBe('Globals');
    expect(tint?.references).toHaveLength(1);
    expect(result.bind.unresolved).toHaveLength(0);
  });

  it('keeps block type names in their own namespace', () => {
    expect(codesOf(`${V}uniform Light { float x; } Light;\n`)).toEqual([]);
  });

  it('collects struct members and nested struct types', () => {
    const result = analyze(`${V}struct Inner { float x; };\nstruct Outer { Inner inner; float y; };\nOuter o;\n`);
    const outer = result.bind.symbols.find((symbol) => symbol.name === 'Outer')!;
    expect([...outer.members.keys()]).toEqual(['inner', 'y']);
    const innerRefs = result.bind.references.filter((reference) => reference.name === 'Inner');
    expect(innerRefs).toHaveLength(1);
    expect(innerRefs[0].symbol?.kind).toBe('struct');
    expect(innerRefs[0].access).toBe('type');
  });

  it('allows redeclaring built-ins (gl_ names) with layout/in/out', () => {
    expect(codesOf(`${V}out gl_PerVertex { vec4 gl_Position; };\nlayout(depth_any) out float gl_FragDepth;\n`)).toEqual([]);
    expect(codesOf(`${V}float gl_Mine;\n`)).toEqual(['GLSL2010']);
  });
});

describe('functions and overloads', () => {
  it('groups overloads under one symbol and links prototype and definition', () => {
    const result = analyze(`${V}float f(float x);\nfloat f(vec2 x);\nfloat f(float x) { return x; }\n`);
    const symbols = result.bind.symbols.filter((symbol) => symbol.name === 'f');
    expect(symbols).toHaveLength(1);
    expect(symbols[0].overloads.map((overload) => overload.signature)).toEqual(['(float)', '(vec2)']);
    expect(symbols[0].overloads[0].prototype).not.toBeNull();
    expect(symbols[0].overloads[0].definition).not.toBeNull();
    expect(symbols[0].overloads[1].definition).toBeNull();
    expect(result.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  });

  it('flags a second definition of the same signature only', () => {
    expect(codesOf(`${V}void f(int a) {}\nvoid f(float a) {}\n`)).toEqual([]);
    expect(codesOf(`${V}void f(int a) {}\nvoid f(int b) {}\n`)).toEqual(['GLSL2003']);
  });

  it('treats array parameter spellings as the same signature', () => {
    expect(codesOf(`${V}void f(float a[2]);\nvoid f(float[2] a) {}\n`)).toEqual([]);
    expect(analyze(`${V}void f(float a[2]);\nvoid f(float[2] a) {}\n`).bind.symbols.filter((s) => s.name === 'f')[0].overloads).toHaveLength(1);
  });

  it('resolves calls, including forward references without a prototype', () => {
    const result = analyze(`${V}void main() { helper(); }\nvoid helper() {}\n`);
    const reference = result.bind.references.find((r) => r.name === 'helper')!;
    expect(reference.symbol?.kind).toBe('function');
    expect(reference.forwardReference).toBe(true);
    expect(result.bind.unresolved).toHaveLength(0);
  });

  it('resolves struct constructor calls to the struct', () => {
    const result = analyze(`${V}struct S { float a; };\nvoid main() { S s = S(1.0); }\n`);
    const calls = result.bind.references.filter((r) => r.name === 'S' && r.access === 'call');
    expect(calls).toHaveLength(1);
    expect(calls[0].symbol?.kind).toBe('struct');
  });

  it('reports undeclared names as unresolved references (built-ins are Agent 07)', () => {
    const result = analyze(`${V}void main() { gl_FragCoord; unknownCall(1); }\n`);
    expect(result.bind.unresolved.map((r) => r.name).sort()).toEqual(['gl_FragCoord', 'unknownCall']);
  });
});

describe('usage flags', () => {
  const flags = (source: string, name: string): { reads: number; writes: number } => {
    const symbol = analyze(`${V}${source}\n`).bind.symbols.find((s) => s.name === name)!;
    return { reads: symbol.reads, writes: symbol.writes };
  };

  it.each([
    ['void main() { float a; float b = a; }', 'a', 1, 0],
    ['void main() { float a; a = 1.0; }', 'a', 0, 1],
    ['void main() { float a; a += 1.0; }', 'a', 1, 1],
    ['void main() { int a; a++; }', 'a', 1, 1],
    ['void main() { int a; --a; }', 'a', 1, 1],
    ['void main() { vec3 a; a.xy = vec2(1.0); }', 'a', 0, 1],
    ['void main() { float a[2]; a[1] = 1.0; }', 'a', 0, 1],
    ['void main() { float a = 1.0; }', 'a', 0, 1],
    ['void main() { float i; float a[2]; a[int(i)] = 1.0; }', 'i', 1, 0],
    ['void f(out float o) {} void main() { float a; f(a); }', 'a', 0, 1],
    ['void f(inout float o) {} void main() { float a; f(a); }', 'a', 1, 1],
    ['void f(in float o) {} void main() { float a; f(a); }', 'a', 1, 0],
    ['void main() { float a; for (int i = 0; i < 3; i++) { a = float(i); } }', 'i', 3, 2],
  ])('%s → %s reads=%i writes=%i', (source, name, reads, writes) => {
    expect(flags(source, name)).toEqual({ reads, writes });
  });

  it('hints about unused and write-only locals but never about interface variables', () => {
    const result = analyze(`${V}uniform float u;\nin float i;\nvoid main() { float unused; float onlyWritten = 1.0; float used = 2.0; onlyWritten = used; }\n`);
    const hints = result.diagnostics.filter((d) => d.severity === 'hint').map((d) => `${d.code}:${result.source.slice(d.range)}`);
    expect(hints).toEqual(['GLSL2004:unused', 'GLSL2006:onlyWritten']);
    expect(result.diagnostics.find((d) => d.code === 'GLSL2004')?.tags).toEqual(['unnecessary']);
  });
});

describe('macros and symbol lookup', () => {
  const source = `${V}#define SCALE 2.0\n#define MAKE(n) float n = SCALE;\nfloat g = SCALE;\nvoid main() { MAKE(local) float x = local * SCALE; }\n`;

  it('creates macro symbols with their uses', () => {
    const result = analyze(source);
    const scale = result.bind.symbols.find((symbol) => symbol.name === 'SCALE' && symbol.kind === 'macro')!;
    expect(scale.references).toHaveLength(2);
    const make = result.bind.symbols.find((symbol) => symbol.name === 'MAKE')!;
    expect(make.references).toHaveLength(1);
    expect(make.typeName).toBe('macro(n)');
  });

  it('marks identifiers produced by a macro with the macro name', () => {
    const result = analyze(`${V}float v;\n#define GET v\nvoid main() { float a = GET; }\n`);
    const reference = result.bind.references.find((r) => r.name === 'v')!;
    expect(reference.viaMacro).toBe('GET');
    expect(reference.symbol?.kind).toBe('variable');
  });

  it('findSymbolAt works for declarations, uses and macro uses', () => {
    const text = `${V}float value = 1.0;\n#define TWICE(x) (x * 2.0)\nvoid main() { float r = TWICE(value); }\n`;
    const result = analyze(text);
    const at = (needle: string, nth = 0, delta = 0): GlslSymbol | null => {
      let index = -1;
      for (let count = 0; count <= nth; count++) {
        index = text.indexOf(needle, index + 1);
      }
      return result.findSymbolAt(index + delta);
    };
    expect(at('value')?.kind).toBe('variable');
    expect(at('value', 1)?.name).toBe('value');
    expect(at('TWICE(value)')?.kind).toBe('macro');
    expect(at('TWICE', 0)?.kind).toBe('macro');
    expect(at('1.0')).toBeNull();
    // a macro use yields both the macro and (further down the list) nothing unrelated
    expect(result.findSymbolsAt(text.indexOf('TWICE(value)')).map((s) => s.name)).toEqual(['TWICE']);
  });

  it('scopeAt returns the innermost scope', () => {
    const text = `${V}void main() { { int deep; } }\n`;
    const result = analyze(text);
    expect(result.bind.scopeAt(text.indexOf('deep')).kind).toBe('block');
    expect(result.bind.scopeAt(0).kind).toBe('global');
  });
});

describe('AnalysisCache', () => {
  it('returns the identical result for identical input and recomputes on change', () => {
    const cache = new AnalysisCache();
    const text = `${V}void main() {}\n`;
    const first = cache.analyze('doc', 1, text);
    expect(cache.analyze('doc', 1, text)).toBe(first);
    expect(cache.hits).toBe(1);
    const second = cache.analyze('doc', 2, `${text}// x\n`);
    expect(second).not.toBe(first);
    expect(cache.analyze('doc', 2, `${text}// x\n`)).toBe(second);
  });

  it('keys on the options too and evicts old documents', () => {
    const cache = new AnalysisCache(2);
    const text = `${V}void main() {}\n`;
    const a = cache.analyze('a', 1, text, { target: { stage: 'fragment' } });
    expect(cache.analyze('a', 1, text, { target: { stage: 'vertex' } })).not.toBe(a);
    cache.analyze('b', 1, text);
    cache.analyze('c', 1, text);
    const misses = cache.misses;
    cache.analyze('a', 1, text, { target: { stage: 'vertex' } });
    expect(cache.misses).toBe(misses + 1);
    cache.invalidate('b');
    cache.clear();
  });
});
