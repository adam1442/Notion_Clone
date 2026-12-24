import { filterSelfChecks } from '@/features/tests/filter';
import { mergeListed, parseListTests } from '@/features/tests/listTests';
import { detectFrameworks, scanText } from '@/features/tests/scan';
import { stackSelfChecks } from '@/features/tests/stackLinks';
import type { ProjectTests } from '@/features/tests/types';

/** Pure self-checks of the Test Explorer (no platform imports; executed in Node via esbuild and on the dev page). */
export interface SelfCheck { name: string; ok: boolean; detail?: string }

const XUNIT = `namespace Shop.Tests;
public class CalcTests
{
    [Fact]
    public void Add() { }
    [Fact(Skip = "later")]
    public void Skipped() { }
    [Theory]
    [InlineData(1, 2)]
    public void Sum(int a, int b) { }
    public class Nested { [Fact] public void Inner() { } }
    public void NotATest() { }
}
public abstract class Base { [Fact] public void FromBase() { } }
`;
const NUNIT = `namespace N.Tests { [TestFixture] public class Fx { [Test] public void One() {} [TestCase(1)] [TestCase(2)] public void Two(int x) {} [Test, Ignore("x")] public void Three() {} } }`;
const MSTEST = `namespace M.Tests { [TestClass] public class Cl { [TestMethod] public void A() {} [DataTestMethod] [DataRow(1)] public void B(int i) {} } }`;
/** Persian identifiers and a class with only a method comment. */
const PERSIAN = `namespace تست { public class کلاس { [Fact] public void جمع_کار_می‌کند() { } } }`;

export function runTestsSelfChecks(): SelfCheck[] {
  const out: SelfCheck[] = [];
  const check = (name: string, ok: boolean, detail?: string): void => void out.push({ name, ok, detail: ok ? undefined : detail });
  for (const f of filterSelfChecks()) check(`filter: ${f}`, false, f);
  for (const f of stackSelfChecks()) check(`stack: ${f}`, false, f);
  if (!filterSelfChecks().length) check('filter builders', true);
  if (!stackSelfChecks().length) check('stack frame links', true);

  const x = scanText('C:/p/CalcTests.cs', XUNIT, 'P', ['xunit']);
  const ids = x.entries.map((e) => e.id).sort();
  check('xunit static discovery', JSON.stringify(ids) === JSON.stringify(['Shop.Tests.CalcTests+Nested.Inner', 'Shop.Tests.CalcTests.Add', 'Shop.Tests.CalcTests.Skipped', 'Shop.Tests.CalcTests.Sum']), JSON.stringify(ids));
  check('xunit theory + skip flags', !!x.entries.find((e) => e.name === 'Sum')?.theory && !!x.entries.find((e) => e.name === 'Skipped')?.skip && !x.entries.find((e) => e.name === 'Add')?.theory);
  check('xunit line numbers', x.entries.find((e) => e.name === 'Add')?.line === 5, String(x.entries.find((e) => e.name === 'Add')?.line));
  const n = scanText('C:/p/Fx.cs', NUNIT, 'P', ['nunit']);
  check('nunit static discovery', n.entries.map((e) => e.name).sort().join() === 'One,Three,Two' && !!n.entries.find((e) => e.name === 'Two')?.theory && !!n.entries.find((e) => e.name === 'Three')?.skip, n.entries.map((e) => e.name).join());
  const m = scanText('C:/p/Cl.cs', MSTEST, 'P', ['mstest']);
  check('mstest static discovery', m.entries.map((e) => e.name).sort().join() === 'A,B' && !!m.entries.find((e) => e.name === 'B')?.theory, m.entries.map((e) => e.name).join());
  const pr = scanText('C:/p/P.cs', PERSIAN, 'P', ['xunit']);
  check('persian identifiers', pr.entries.length === 1 && pr.entries[0].id === 'تست.کلاس.جمع_کار_می‌کند', pr.entries.map((e) => e.id).join());
  check('no framework attrs → nothing', scanText('C:/p/Z.cs', 'class A { void M() {} }', 'P', []).entries.length === 0);

  const fw = detectFrameworks({ packageRefs: [{ id: 'xunit', source: 'csproj' }, { id: 'Microsoft.NET.Test.Sdk', source: 'csproj' }, { id: 'MSTest.TestFramework', source: 'csproj' }], properties: {} });
  check('framework detection from package refs', fw.isTest && fw.frameworks.join() === 'xunit,mstest', fw.frameworks.join());
  check('plain library is not a test project', !detectFrameworks({ packageRefs: [{ id: 'Newtonsoft.Json', source: 'csproj' }], properties: {} }).isTest);

  const l1 = parseListTests(['Build succeeded.', 'The following Tests are available:', '    Shop.Tests.CalcTests.Add', '    Shop.Tests.CalcTests.Sum(a: 1, b: 2)', '', 'Done']);
  check('list-tests (xunit names)', l1.names.length === 2 && !l1.fallback, JSON.stringify(l1));
  const l2 = parseListTests(['Die folgenden Tests sind verfügbar:', '    Add', '    Two(1)', '    Two(2)', 'Test run summary']);
  check('list-tests localised → fallback', l2.fallback && l2.names.join() === 'Add,Two(1),Two(2)', JSON.stringify(l2));
  check('list-tests strips ANSI', parseListTests(['\u001b[0mThe following Tests are available:', '    A.B.C']).names[0] === 'A.B.C');

  const proj: ProjectTests = { path: 'P', name: 'P', dir: 'C:/p', assembly: 'P', tfms: ['net8.0'], frameworks: ['nunit'], classes: {}, entries: [...n.entries, { ...n.entries[0], id: 'N.Tests.Fx.Gone', key: 'P::N.Tests.Fx.Gone', name: 'Gone' }] };
  const merged = mergeListed(proj, ['One', 'Two(1)', 'Two(2)', 'Extra.Ns.Cls.Only']);
  const byName = Object.fromEntries(merged.entries.map((e) => [e.name, e]));
  check('merge: static wins location, real list marks both', byName.One?.source === 'both' && byName.One.file === 'C:/p/Fx.cs' && byName.Two?.theory === true, JSON.stringify(merged.entries.map((e) => [e.name, e.source])));
  check('merge: real list wins existence', !byName.Gone && !byName.Three && !!byName.Only && byName.Only.source === 'real', merged.entries.map((e) => e.name).join());
  check('merge: empty list changes nothing', mergeListed(proj, []).entries.length === proj.entries.length);
  return out;
}
