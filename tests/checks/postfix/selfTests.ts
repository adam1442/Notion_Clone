import { inNonCode, lex } from '@/features/postfix/csLex';
import { scanExpression } from '@/features/postfix/exprScan';
import { inferKinds } from '@/features/postfix/exprKind';
import { buildSnippet, suggestName } from '@/features/postfix/snippet';
import { parseUserTemplates } from '@/features/postfix/templates';

/** Each source ends with the dot the user just typed. */
const SCAN: [string, string | null][] = [
  ['var a = foo.Bar().', 'foo.Bar()'],
  ['return x.Items[0].Name.', 'x.Items[0].Name'],
  ['if (a.b<C>(d)[e].', 'a.b<C>(d)[e]'],
  ['x = await Foo(1).', 'await Foo(1)'],
  ['var y = new List<int>(3).', 'new List<int>(3)'],
  ['foo(bar, baz.Qux.', 'baz.Qux'],
  ['x = (a + b).', '(a + b)'],
  ['s = "abc;(".', '"abc;("'],
  ['s = $@"a ""q"" {x}".', '$@"a ""q"" {x}"'],
  ["c = 'x'.", "'x'"],
  ["c = '\\n'.", "'\\n'"],
  ['this._items.', 'this._items'],
  ['var q = a?.b.', 'a?.b'],
  ['    items\n        .Where(x => x.Ok)\n        .', 'items\n        .Where(x => x.Ok)'],
  ['var n = نام.', 'نام'],
  ['i = 10 + count.', 'count'],
  ['x = cond ? a.b : c.d.', 'c.d'],
  ['if (a == b.', 'b'],
  ['f = x => x.Name.', 'x.Name'],
  ['var z = map["k)"].', 'map["k)"]'],
  ['var z = a! .', 'a!'],
  ['var t = typeof(Foo).', 'typeof(Foo)'],
  ['x = base.', 'base'],
  ['x = ;.', null],
  ['x = a?.', null],
  ['x = new int[3].', 'new int[3]'],
  ['M(a, b)(c).', 'M(a, b)(c)'],
];

export function runPostfixSelfTests(): { passed: number; failed: string[] } {
  let passed = 0;
  const failed: string[] = [];
  const check = (name: string, ok: boolean, detail = ''): void => { if (ok) passed++; else failed.push(`${name}${detail ? ` — ${detail}` : ''}`); };
  for (const [src, want] of SCAN) {
    const got = scanExpression(src, src.length - 1)?.text ?? null;
    check(`scan ${JSON.stringify(src)}`, got === want, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
  }
  check('inNonCode line comment', inNonCode('a // x.', 6));
  check('inNonCode string', inNonCode('s = "a.b', 7));
  check('inNonCode code', !inNonCode('s = "a"; x.', 9));
  check('inNonCode block comment', inNonCode('/* a. */', 4));
  check('inNonCode after block', !inNonCode('/* a */ x.', 9));
  check('lex mask', lex('a "b" // c\nd').masked === 'a " "     \nd', JSON.stringify(lex('a "b" // c\nd').masked));
  const fe = buildSnippet({ template: 'foreach (var $item$ in $EXPR$)\n{\n\t$END$\n}', expr: 'xs', baseIndent: '', len: null });
  check('snippet foreach', fe === 'foreach (var ${1:item} in xs)\n{\n\t$0\n}', fe);
  const multi = buildSnippet({ template: 'return $EXPR$;', expr: 'a\n    .B()\n    .C()', baseIndent: '    ', len: null });
  check('snippet multi-line reindent', multi === 'return a\n.B()\n.C();', JSON.stringify(multi));
  const lenSnippet = buildSnippet({ template: 'for (var $i$ = 0; $i$ < $EXPR$.$LEN$; $i$++)', expr: 'xs', baseIndent: '', len: null });
  check('snippet mirrors + choice', lenSnippet === 'for (var ${1:i} = 0; $1 < xs.${2|Length,Count|}; $1++)', lenSnippet);
  check('snippet escapes $', buildSnippet({ template: '$EXPR$', expr: '$"a{b}"', baseIndent: '', len: null }) === '\$"a{b}"');
  check('suggestName', suggestName('repo.GetItems()') === 'items' && suggestName('new Foo(1)') === 'foo' && suggestName('a.b[0]') === 'b' && suggestName('x.class') === 'value');
  check('kind literal', inferKinds('true', '', 0).kinds.has('bool'));
  check('kind declared list', inferKinds('items', 'class A { List<int> items; void M() { items.', 40).kinds.has('enumerable'));
  check('kind declared int is not nullable', !inferKinds('n', 'void M(int n) { n.', 17).kinds.has('nullable'));
  check('kind unknown', !inferKinds('mystery', 'x', 0).known);
  const parsed = parseUserTemplates([{ key: 'ifnull', template: 'if ($EXPR$ is null) {}', applicableWhen: 'nullable' }, { key: '1bad', template: '$EXPR$' }, { key: 'nope', template: 'x' }]);
  check('user template validation', parsed.items.length === 1 && parsed.errors.length === 2, JSON.stringify(parsed.errors));
  return { passed, failed };
}
