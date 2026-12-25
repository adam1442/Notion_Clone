// Usage: node scripts/run-vite-check.mjs tests/suites (via tests/suites.test.ts)
// Deterministic unit checks for the editing-intelligence core (pure modules, no Monaco/DOM).
import { scan, contextAt, isChainPrefix, isUnbalancedOpen } from '../../src/features/editor/intelligence/csScan';
import { classifyKind, parseSignature, parseTypeParams, planFinish, commitCharsFor, bareName, labelIsGeneric, type PlanInput } from '../../src/features/editor/intelligence/completionPlan';
import { parseComplexEdit, shapeComplex, toSnippet, dropDuplicateUsings, existingUsings } from '../../src/features/editor/intelligence/complexEdit';
import { smartEnter } from '../../src/features/editor/intelligence/smartEnter';
import { shouldPairAngle } from '../../src/features/editor/intelligence/angle';
import { onTypeScope, keepInScope } from '../../src/features/editor/intelligence/onType';
import { planSemicolon } from '../../src/features/editor/intelligence/smartSemicolon';
import { completeStatement } from '../../src/features/editor/intelligence/completeStatement';
import { braceStyleOf, registerSmartTyping, smartTypingFor } from '../../src/features/editor/intelligence/profiles';
import { ALL_ON } from '../../src/features/editor/intelligence/settings';

let pass = 0, fail = 0;
const t = (name: string, ok: boolean, detail?: unknown): void => { if (ok) pass++; else { fail++; console.error('FAIL', name, detail !== undefined ? JSON.stringify(detail) : ''); } };
const eq = (name: string, a: unknown, b: unknown): void => t(name, JSON.stringify(a) === JSON.stringify(b), { got: a, want: b });

/** Minimal Monaco snippet expander: `$0`/`$1`/`${1:x}`/escapes → text + caret index (first of `$1`, else `$0`). */
function expand(snip: string): { text: string; caret: number } {
  let out = '', c0 = -1, c1 = -1;
  for (let i = 0; i < snip.length; i++) {
    const ch = snip[i];
    if (ch === '\\' && /[\\$}]/.test(snip[i + 1] ?? '')) { out += snip[++i]; continue; }
    const m = /^\$(\d)|^\$\{(\d):?([^}]*)\}/.exec(snip.slice(i));
    if (ch === '$' && m) { const n = Number(m[1] ?? m[2]); if (n === 0) c0 = out.length; else if (c1 < 0) c1 = out.length; out += m[3] ?? ''; i += m[0].length - 1; continue; }
    out += ch;
  }
  return { text: out, caret: c1 >= 0 ? c1 : c0 >= 0 ? c0 : out.length };
}
const withCaret = (s: string): { text: string; off: number } => ({ text: s.replace('|', ''), off: s.indexOf('|') });

// ---------- scanner ----------
const body = 'class A\n{\n    void M()\n    {\n        Foo();\n        |\n    }\n}';
{ const { text, off } = withCaret(body); const s = scan(text, off); eq('scan stack kinds', s.stack.map((d) => d.kind), ['type', 'block']); eq('scope block', contextAt(text, off).scope, 'block'); }
{ const { text, off } = withCaret('var x = new Foo { A = 1, B = |'); t('initializer scope', contextAt(text, off).scope === 'initializer'); }
{ const { text, off } = withCaret('class A { int x = Foo(|'); eq('inside call = expr', contextAt(text, off).scope, 'expr'); }
{ const { text, off } = withCaret('void M() { var s = "{ ("; |'); eq('braces in strings ignored', scan(text, off).stack.length, 1); }
{ const { text, off } = withCaret('void M() { for (int i = 0; |'); eq('inside for-header = expr', contextAt(text, off).scope, 'expr'); }
{ const { text, off } = withCaret('void M() { if (x) |'); t('after if-header is statement start', contextAt(text, off).prefix.trim() === '', contextAt(text, off).prefix); }
t('chain: this.', isChainPrefix('this.')); t('chain: a.b(c).d<T>.', isChainPrefix('a.b(c).d<T>.')); t('chain: empty', isChainPrefix('  ')); t('chain: await', isChainPrefix('await Task.'));
t('chain: var x =', !isChainPrefix('var x = ')); t('chain: return', !isChainPrefix('return ')); t('chain: if (a.', !isChainPrefix('if (a.')); t('chain: x = a.', !isChainPrefix('x = a.'));
t('unbalanced open', isUnbalancedOpen('class A {\n', 8)); t('balanced open', !isUnbalancedOpen('class A {\n}\n', 8));

// ---------- signatures ----------
const sig = (name: string, s: string) => parseSignature(name, '```csharp\n' + s + '\n```');
eq('sig no params', sig('Refresh', 'void MainWindow.Refresh()')?.params, 0);
eq('sig 2 params', sig('CreateWindow', 'Window MainWindow.CreateWindow(string title, int width)')?.required, 2);
eq('sig optional-only', (({ params, required }) => [params, required])(sig('Tick', 'void M.Tick(int count = 1, bool force = false)')!), [2, 0]);
eq('sig overloads', parseSignature('Show', '```csharp\nvoid Window.Show()\n```\n(+ 2 overloads)')?.overloads, 2);
eq('sig nested generic params split', sig('F', 'void C.F(Dictionary<string, int> a, int b)')?.params, 2);
eq('sig this-extension param', sig('Select', 'IEnumerable<R> E.Select<S, R>(this IEnumerable<S> source, Func<S, R> f)')?.explicitTypeArgs, false);
eq('sig return-only T is explicit', sig('GetRequiredService', 'T X.GetRequiredService<T>(this IServiceProvider p)')?.explicitTypeArgs, true);
eq('sig absent', parseSignature('Nope', 'void A.B()'), null);
eq('type params', parseTypeParams('Dictionary', '```csharp\nclass System.Collections.Generic.Dictionary<TKey, TValue>\n```'), ['TKey', 'TValue']);
eq('kinds', [classifyKind(2), classifyKind(4), classifyKind(7), classifyKind(22), classifyKind(10), classifyKind(6)], ['callable', 'callable', 'type', 'type', 'other', 'other']);
eq('bareName', [bareName('List<>'), bareName('OnStartup(StartupEventArgs e)')], ['List', 'OnStartup']); t('labelIsGeneric', labelIsGeneric('List<>') && labelIsGeneric('Select<>') && !labelIsGeneric('StringBuilder'));

// ---------- plans ----------
const plan = (src: string, o: Partial<PlanInput> & { name: string; cls?: 'callable' | 'type' | 'other' }) => {
  const { text, off } = withCaret(src);
  const wordStart = off - o.name.length;
  const lineEnd = text.indexOf('\n', off) < 0 ? text.length : text.indexOf('\n', off);
  return planFinish({ cls: o.cls ?? 'callable', genericHint: false, info: null, typeParams: [], ctx: contextAt(text, wordStart), after: text.slice(off, lineEnd), settings: ALL_ON, ...o });
};
const info = (s: string, n: string) => parseSignature(n, '```csharp\n' + s + '\n```');
const bodyCtx = 'class A { void M() {\n        Refresh| \n    } }';
eq('non-void result can be chained → no semicolon', plan('class A { void M() {\n  CreateWindow|\n} }', { name: 'CreateWindow', info: info('Window W.CreateWindow(string t, int w)', 'CreateWindow') })?.suffix, '($0)');
eq('void with params → inside parens + semicolon', plan('class A { void M() {\n  Open|\n} }', { name: 'Open', info: info('void W.Open(string t)', 'Open') })?.suffix, '($0);');
eq('no params → after parens + semicolon', plan('class A { void M() {\n  Refresh|\n} }', { name: 'Refresh', info: info('void W.Refresh()', 'Refresh') })?.suffix, '()$0'.replace('$0', ';$0'));
eq('optional-only → after parens', plan('class A { void M() {\n  Tick|\n} }', { name: 'Tick', info: info('void W.Tick(int c = 1)', 'Tick') })?.insideParens, false);
eq('overloaded → inside', plan('class A { void M() {\n  Show|\n} }', { name: 'Show', info: parseSignature('Show', '```csharp\nvoid W.Show()\n```\n(+ 1 overload)') })?.insideParens, true);
eq('expression → no semicolon', plan('class A { void M() {\n  var x = GetTitle|\n} }', { name: 'GetTitle', info: info('string W.GetTitle()', 'GetTitle') })?.suffix, '()$0');
eq('inside call args → no semicolon', plan('class A { void M() {\n  Foo(GetTitle|\n} }', { name: 'GetTitle', info: info('string W.GetTitle()', 'GetTitle') })?.suffix, '()$0');
eq('return expression → no semicolon', plan('class A { void M() {\n  return GetTitle|\n} }', { name: 'GetTitle', info: info('string W.GetTitle()', 'GetTitle') })?.suffix, '()$0');
eq('if condition → no semicolon', plan('class A { void M() {\n  if (GetTitle|\n} }', { name: 'GetTitle', info: info('bool W.GetTitle()', 'GetTitle') })?.suffix, '()$0');
eq('fluent chain start → semicolon', plan('class A { void M() {\n  Console.WriteLine|\n} }', { name: 'WriteLine', info: info('void Console.WriteLine()', 'WriteLine') })?.suffix, '();$0');
eq('lambda arg → no semicolon', plan('class A { void M() {\n  x.Select(a => a.Name|\n} }', { name: 'Name', info: info('string A.Name()', 'Name') })?.suffix, '()$0');
eq('text after caret (not end of line) → no semicolon', plan('class A { void M() {\n  Refresh| + 1\n} }', { name: 'Refresh', info: info('int W.Refresh()', 'Refresh') })?.suffix, '()$0');
eq('existing parens → nothing', plan('class A { void M() {\n  Refresh|();\n} }', { name: 'Refresh', info: info('void W.Refresh()', 'Refresh') }), null);
eq('declaration position → nothing', plan('class A {\n  public void Refresh|\n}', { name: 'Refresh', info: info('void W.Refresh()', 'Refresh') }), null);
eq('unknown signature → inside parens', plan('class A { void M() {\n  Foo|\n} }', { name: 'Foo' })?.suffix, '($0)');
eq('generic type decl', plan('class A { void M() {\n  List|\n} }', { name: 'List', cls: 'type', genericHint: true })?.suffix, '<$1>');
eq('generic type in new', plan('class A { void M() {\n  var d = new Dictionary|\n} }', { name: 'Dictionary', cls: 'type', genericHint: true })?.suffix, '<$1>($0)');
eq('non-generic type → none', plan('class A { void M() {\n  StringBuilder|\n} }', { name: 'StringBuilder', cls: 'type' }), null);
eq('non-generic type in new → parens', plan('class A { void M() {\n  var d = new StringBuilder|\n} }', { name: 'StringBuilder', cls: 'type' })?.suffix, '($0)');
eq('existing <> → no duplicate', plan('class A { void M() {\n  List|<int> x;\n} }', { name: 'List', cls: 'type', genericHint: true }), null);
eq('using directive → none', plan('using System.Collections.Generic|;', { name: 'Generic', cls: 'type', genericHint: true }), null);
eq('generic method explicit', plan('class A { void M() {\n  var s = sp.GetRequiredService|\n} }', { name: 'GetRequiredService', info: info('T X.GetRequiredService<T>(this IServiceProvider p)', 'GetRequiredService') })?.suffix, '<$1>()$0');
eq('generic method inferable → no <>', plan('class A { void M() {\n  var s = xs.Select|\n} }', { name: 'Select', info: info('IEnumerable<R> E.Select<S, R>(this IEnumerable<S> s, Func<S, R> f)', 'Select') })?.suffix, '($0)');
eq('in string → none', plan('class A { void M() {\n  var s = "Refresh|";\n} }', { name: 'Refresh' }), null);
eq('parens off', plan('class A { void M() {\n  Foo|\n} }', { name: 'Foo', settings: { ...ALL_ON, autoParens: false } }), null);
eq('semicolon off', plan('class A { void M() {\n  Foo|\n} }', { name: 'Foo', settings: { ...ALL_ON, autoSemicolon: false }, info: info('void W.Foo(int a)', 'Foo') })?.suffix, '($0)');
eq('generics off', plan('class A { void M() {\n  List|\n} }', { name: 'List', cls: 'type', genericHint: true, settings: { ...ALL_ON, autoGenerics: false } }), null);

// ---------- complex edits / override ----------
const cmd = (newText: string, caret: number, range = { start: { line: 6, character: 4 }, end: { line: 6, character: 16 } }) => ({ title: 'x', command: 'roslyn.client.completionComplexEdit', arguments: [{ uri: 'file:///a.cs' }, { range, newText }, false, caret] });
const doc = 'using System.Windows;\n\nnamespace ExampleApp;\n\npublic partial class App : Application\n{\n    override ons\n}\n';
const startOff = doc.indexOf('override');
const nt = 'protected override void OnStartup(StartupEventArgs e)\r\n    {\r\n        base.OnStartup(e);\r\n    }';
const ce = parseComplexEdit(cmd(nt, startOff + nt.indexOf('base.') + 'base.OnStartup(e);'.length))!;
t('complex parsed', !!ce && !ce.isSnippet);
eq('non-complex command ignored', parseComplexEdit({ title: 'x', command: 'other', arguments: [] }), null);
const sh = shapeComplex(ce, startOff);
eq('override text', sh.text, 'protected override void OnStartup(StartupEventArgs e)\n    {\n        base.OnStartup(e);\n        \n    }');
eq('override caret on blank body line', sh.text.slice(0, sh.caret).split('\n').length, 4);
{ const ex = expand(toSnippet(sh)); t('override snippet roundtrip', ex.text === sh.text, ex.text); t('base call exactly once', (ex.text.match(/base\.OnStartup/g) ?? []).length === 1); eq('snippet caret = blank line', ex.caret, sh.caret); }
{ const ex = expand(toSnippet(shapeComplex(parseComplexEdit(cmd('public override string ToString()\r\n    {\r\n        return base.ToString();\r\n    }', -1))!, 0))); t('non-void override untouched, caret at end', ex.text.endsWith('}') && ex.caret === ex.text.length, ex); }
{ const ex = expand(toSnippet({ text: 'a$b}c\\', caret: 1, snippet: false })); eq('escapes', ex.text, 'a$b}c\\'); }
{
  const have = existingUsings((n) => ['using System;', 'using System.Linq;', '', 'namespace X;'][n - 1] ?? '', 4);
  const out = dropDuplicateUsings([{ text: 'using System.Linq;\n' }, { text: 'using System.Text;\n' }, { text: 'using System.Text;\n' }, { text: 'foo' }], have);
  eq('duplicate usings dropped', out?.map((e) => e.text), ['using System.Text;\n', 'foo']);
}

// ---------- Smart Enter ----------
const enter = (src: string, indent = '    ') => {
  const { text, off } = withCaret(src);
  const e = smartEnter({ text, offset: off, indent, eol: '\n' });
  if (!e) return null;
  const out = text.slice(0, e.start) + e.text + text.slice(e.end);
  return out.slice(0, e.caret) + '|' + out.slice(e.caret);
};
eq('brace on header line, unbalanced', enter('public class MainWindow {|'), 'public class MainWindow\n{\n    |\n}');
eq('brace on header line, closer exists below', enter('public class MainWindow {|\n}'), 'public class MainWindow\n{\n    |\n}');
eq('empty braces', enter('class A\n{|}'), 'class A\n{\n    |\n}');
eq('empty braces inside one-liner class', enter('class A { void M() {|} }'), 'class A { void M()\n{\n    |\n} }');
eq('own-line brace, unbalanced', enter('class A\n{|'), 'class A\n{\n    |\n}');
eq('own-line brace, balanced → only indent', enter('class A\n{|\n}'), 'class A\n{\n    |\n}');
eq('nested method indent', enter('class A\n{\n    void M() {|\n    }\n}'), 'class A\n{\n    void M()\n    {\n        |\n    }\n}');
eq('tabs', enter('class A {|', '\t'), 'class A\n{\n\t|\n}');
eq('two-space indent', enter('class A {|', '  '), 'class A\n{\n  |\n}');
eq('namespace', enter('namespace X {|'), 'namespace X\n{\n    |\n}');
eq('property accessor block', enter('class A\n{\n    int P\n    {\n        get {|\n        }\n    }\n}'), 'class A\n{\n    int P\n    {\n        get\n        {\n            |\n        }\n    }\n}');
eq('object initializer', enter('var x = new Foo {|}'), 'var x = new Foo\n{\n    |\n}');
eq('lambda block keeps the call closer', enter('    x.ForEach(a => {|});'), '    x.ForEach(a =>\n    {\n        |\n    });');
eq('else is split from the closing brace', enter('    } else {|}'), '    }\n    else\n    {\n        |\n    }');
eq('wrapped parameter list uses the header indent', enter('    void M(int a,\n            int b) {|}'), '    void M(int a,\n            int b)\n    {\n        |\n    }');
{ const src = withCaret('void main() {|}'); const e = smartEnter({ text: src.text, offset: src.off, indent: '    ', eol: '\n', braceStyle: 'keep' })!; eq('K&R keeps the brace', src.text.slice(0, e.start) + e.text + src.text.slice(e.end), 'void main() {\n    \n}'); }
eq('brace in string → default', enter('var s = "{|'), null);
eq('brace in comment → default', enter('// foo {|'), null);
eq('text after caret → default', enter('class A { |int x;'), null);
eq('no brace → default', enter('int x = 1;|'), null);

// ---------- generic pairing ----------
const pair = (src: string): boolean => { const { text, off } = withCaret(src); return shouldPairAngle(text, off); };
t('pair: declaration List<', pair('class A { void M() {\n  List<|\n} }'));
t('pair: new Dictionary<', pair('class A { void M() {\n  var d = new Dictionary<|\n} }'));
t('pair: field Task<', pair('class A {\n  public Task<|\n}'));
t('pair: nested', pair('class A { void M() {\n  Dictionary<string, List<|\n} }'));
t('pair: typeof(', pair('class A { void M() {\n  var t = typeof(List<|\n} }'));
t('pair: parameter list', pair('class A {\n  public void Foo(List<|\n}'));
t('no pair: comparison i<', !pair('class A { void M() {\n  for (int i = 0; i<|\n} }'));
t('no pair: if (Count<', !pair('class A { void M() {\n  if (Count<|\n} }'));
t('no pair: x = Count<', !pair('class A { void M() {\n  var b = Count<|\n} }'));
t('no pair: return Count<', !pair('class A { void M() {\n  return Count<|\n} }'));
t('no pair: lowercase', !pair('class A { void M() {\n  list<|\n} }'));
t('no pair: call arg', !pair('class A { void M() {\n  Foo(Count<|\n} }'));
t('no pair: in string', !pair('class A { void M() {\n  var s = "List<|\n} }'));
t('no pair: next char identifier', !pair('class A { void M() {\n  List<|x\n} }'));

// ---------- on-type formatting scope ----------
{
  const lineOf = (text: string) => (o: number): number => text.slice(0, o).split('\n').length;
  const s1 = 'class A {\n  void M() {\n    var result=CalculateValue( 10,20 );|\n  }\n}';
  const a = withCaret(s1); const sc = onTypeScope(a.text, a.off, ';', lineOf(a.text));
  eq('scope for ;', sc, { startLine: 3, endLine: 3 });
  const multi = withCaret('class A {\n  void M() {\n    var r = Foo(1,\n      2);|\n  }\n}'); eq('multi-line statement scope', onTypeScope(multi.text, multi.off, ';', lineOf(multi.text)), { startLine: 3, endLine: 4 });
  const f = withCaret('class A {\n  void M() {\n    for (int i = 0;|\n  }\n}'); eq('for header → no request', onTypeScope(f.text, f.off, ';', lineOf(f.text)), null);
  const st = withCaret('class A {\n  void M() {\n    var s = "a;|\n  }\n}'); eq('inside string → no request', onTypeScope(st.text, st.off, ';', lineOf(st.text)), null);
  const cm = withCaret('class A {\n  void M() {\n    // x;|\n  }\n}'); eq('inside comment → no request', onTypeScope(cm.text, cm.off, ';', lineOf(cm.text)), null);
  const br = withCaret('class A {\n  void M() {\n    x = 1;\n  }|\n}'); eq('} scope = block', onTypeScope(br.text, br.off, '}', lineOf(br.text)), { startLine: 2, endLine: 4 });
  const mk = (a: number, b: number) => ({ range: { startLineNumber: a, endLineNumber: b } });
  eq('edits outside scope dropped', keepInScope([mk(3, 3), mk(1, 1), mk(3, 9)], { startLine: 3, endLine: 4 }), [mk(3, 3)]);
  eq('CRLF re-indent from the previous line is kept', keepInScope([mk(2, 3), mk(1, 3)], { startLine: 3, endLine: 3 }, () => true), [mk(2, 3)]);
  eq('non-blank edit from the previous line is dropped', keepInScope([mk(2, 3)], { startLine: 3, endLine: 3 }, () => false), []);
}

// ---------- real Roslyn resolve payloads (captured from roslyn-language-server 5.13) ----------
const md = (code: string, rest = ''): string => '```csharp\n' + code + '\n```\n' + rest;
const writeLine = parseSignature('WriteLine', md('void Console.WriteLine()', '&nbsp;\\(\\+ 19 overloads\\)  \nWrites the current line terminator\\.'))!;
eq('escaped overload note is read', [writeLine.overloads, writeLine.returnsVoid], [19, true]);
for (const n of ['Count', 'First', 'ToList']) eq(`${n}<> is inferred from the receiver`, parseSignature(n, md(`(extension) int IEnumerable<int>.${n}<int>()`))!.explicitTypeArgs, false);
eq('OfType<> needs a type argument', parseSignature('OfType', md('(extension) IEnumerable<TResult> System.Collections.IEnumerable.OfType<TResult>()'))!.explicitTypeArgs, true);
eq('static Make<T>() needs a type argument', parseSignature('Make', md('T Foo.Make<T>()'))!.explicitTypeArgs, true);
eq('generic return type is read whole', parseSignature('Get', md('Dictionary<string, int> C.Get()'))!.returnsVoid, false);
t('awaitable task', parseSignature('Delay', md('(awaitable) Task Task.Delay(int millisecondsDelay)'))!.returnsTask);
const inBody = (line: string): string => `class A { async Task M() {\n  ${line}\n} }`;
eq('Console.WriteLine → inside, ;', plan(inBody('Console.WriteLine|'), { name: 'WriteLine', info: writeLine })?.suffix, '($0);');
eq('await Task.Delay → ;', plan(inBody('await Task.Delay|'), { name: 'Delay', info: info('(awaitable) Task Task.Delay(int ms)', 'Delay') })?.suffix, '($0);');
eq('Task without await can be chained', plan(inBody('Task.Delay|'), { name: 'Delay', info: info('(awaitable) Task Task.Delay(int ms)', 'Delay') })?.suffix, '($0)');
eq('method group argument', plan(inBody('list.ForEach(Console.WriteLine|'), { name: 'WriteLine', info: writeLine }), null);
eq('event subscription', plan(inBody('Click += OnClick|'), { name: 'OnClick', info: info('void A.OnClick()', 'OnClick') }), null);
eq('statement lambda body still calls', plan(inBody('Run(() => Stop|'), { name: 'Stop', info: info('void A.Stop()', 'Stop') })?.suffix, '()$0');
eq('nameof → name only', plan(inBody('var n = nameof(Stop|'), { name: 'Stop', info: info('void A.Stop()', 'Stop') }), null);
eq('throw new → ;', plan(inBody('throw new Oops|'), { name: 'Oops', cls: 'type' })?.suffix, '($0);');
eq('commit chars: finished items', commitCharsFor([' ', '.', '('], true), []);
eq('commit chars: others lose space only', commitCharsFor([' ', '.', ';'], false), ['.', ';']);

// ---------- smart semicolon ----------
const semi = (src: string): string | null => {
  const { text, off } = withCaret(src);
  const m = planSemicolon(text, off);
  return m && `${text.slice(0, m.at)};|${text.slice(m.at + m.remove)}`;
};
eq('; leaves the call', semi(inBody('Foo(a|)')), inBody('Foo(a);|'));
eq('; leaves nested calls and types over', semi(inBody('Foo(Bar(a|));')), inBody('Foo(Bar(a));|'));
eq('; types over ;', semi(inBody('x = 1|;')), inBody('x = 1;|'));
eq('; in one-line lambda', semi(inBody('Run(() => { Foo(|); });')), inBody('Run(() => { Foo();| });'));
for (const src of ['for (int i = 0|)', 'if (x|)', 'Foo("a|")', 'Foo(a|, b)', 'Foo(a|', 'var x = 1|']) eq(`plain ; for ${src}`, semi(inBody(src)), null);

// ---------- complete statement ----------
const complete = (src: string): string | null => {
  const { text, off } = withCaret(src);
  const e = completeStatement({ text, offset: off, indent: '    ', eol: '\n' });
  if (!e) return null;
  const out = text.slice(0, e.start) + e.text + text.slice(e.end);
  return out.slice(0, e.caret) + '|' + out.slice(e.caret);
};
const wrap = (body: string): string => `class A\n{\n    void M()\n    {\n${body}\n    }\n}`;
eq('call: close and terminate', complete(wrap('        Foo(Bar(1|')), wrap('        Foo(Bar(1));\n        |'));
eq('if: open a body', complete(wrap('        if (x > 0|')), wrap('        if (x > 0)\n        {\n            |\n        }'));
eq('else: open a body', complete(wrap('        else|')), wrap('        else\n        {\n            |\n        }'));
eq('existing brace is reused', complete(wrap('        while (x|\n        {\n        }')), wrap('        while (x)\n        {\n            |\n        }'));
eq('inline body is terminated', complete(wrap('        if (x) Stop(|')), wrap('        if (x) Stop();\n        |'));
eq('method header', complete('class A\n{\n    public void Run(int a|\n}'), 'class A\n{\n    public void Run(int a)\n    {\n        |\n    }\n}');
eq('field is not a method', complete('class A\n{\n    int x = F()|\n}'), 'class A\n{\n    int x = F();\n    |\n}');
eq('comment stays behind', complete(wrap('        Foo(| // hi')), wrap('        Foo(); // hi\n        |'));
eq('terminated line → new line', complete(wrap('        x++;|')), wrap('        x++;\n        |'));
eq('increment is terminated', complete(wrap('        x++|')), wrap('        x++;\n        |'));

// ---------- profiles ----------
eq('csharp is built in', smartTypingFor('csharp')?.angleBrackets, true);
{ const a = registerSmartTyping('x-lang', { braceStyle: 'keep' }); const b = registerSmartTyping('x-lang', { braceStyle: () => 'allman' });
  eq('latest profile wins', braceStyleOf(smartTypingFor('x-lang')!), 'allman'); b.dispose(); eq('dispose restores', braceStyleOf(smartTypingFor('x-lang')!), 'keep'); a.dispose(); eq('gone', smartTypingFor('x-lang'), undefined); }

console.log(`editor-intel-checks: ${pass} passed, ${fail} failed`);
process.exitCode = fail ? 1 : 0;
