import { extractExpression, wordAt } from '../../src/features/debug/expression';
let failed = 0;
function t(line: string, at: string, want: string | null, nth = 0): void {
  let idx = -1; for (let i = 0; i <= nth; i++) idx = line.indexOf(at, idx + 1);
  const got = extractExpression(line, idx)?.expr ?? null;
  if (got !== want) { failed++; console.error(`FAIL ${JSON.stringify(line)} @${at}: want ${want} got ${got}`); }
}
t('var x = a.b.c + 1;', 'c', 'a.b.c'); t('var x = a.b.c + 1;', 'b', 'a.b');
t('foo(a.b);', 'b', 'a.b'); t('Foo.Bar();', 'Bar', null); t('Foo.Bar();', 'Foo', 'Foo');
t('return this.name;', 'name', 'this.name'); t('x = arr[i].p;', 'p', 'arr[i].p'); t('x = a?.b;', 'b', 'a?.b');
t('var v = GetX().y;', 'y', null); t('var s = "abc def";', 'abc', null); t('// comment x', 'x', null);
t('var s = $"v={val} t";', 'val', 'val'); t('int x = 5;', '5', null); t('string s;', 'string', null);
t('x /* c */ + y', 'y', 'y'); t("char c = 'q';", 'q', null); t('var نام = count;', 'count', 'count'); t('var s = @"a ""b"" c"; d++;', 'd', 'd');
t('new Foo(a)', 'a', 'a'); t('List<int> l;', 'l', 'l'); t('x = items[idx + 1].Name;', 'Name', 'items[idx + 1].Name');
if (wordAt('foo.bar', 4) !== 'bar') { failed++; console.error('FAIL wordAt'); }
console.log(failed ? `${failed} failed` : 'expression-check: all passed'); process.exit(failed ? 1 : 0);
