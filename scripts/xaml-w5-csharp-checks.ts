// W5 WP-A: C# 14/15 tolerance of the declaration index (union, closed, extension blocks, field keyword, with(...), partial ctor/event…).
import { CsIndex } from '@/features/xaml/project/csindex/csIndex';
import { parseCs } from '@/features/xaml/project/csindex/parser';
import { TypeQuery } from '@/features/xaml/project/csindex/typeQuery';
import { all, eq, finish, ok, t } from './w5-kit';

const names = (src: string): string[] => parseCs('a.cs', src).types.map((x) => x.name);
const members = (src: string, ty: string): string[] => parseCs('a.cs', src).types.find((x) => x.name === ty)?.members.map((m) => m.name) ?? [];

// ---- unions
t('union', 'file-scoped one-liner is a type, neighbours survive', () => eq(names('namespace N;\npublic class A {}\npublic union Pet(Cat, Dog);\npublic class B { public int X {get;set;} }'), ['A', 'Pet', 'B']));
t('union', 'kind is union with cases', () => {
  const ty = parseCs('a.cs', 'public union Pet(Cat, Dog<int>, string?);').types[0];
  return all(eq(ty.kind, 'union'), eq(ty.cases, ['Cat', 'Dog<int>', 'string?'], 'cases'));
});
t('union', 'Value member synthesised', () => eq(members('public union Pet(Cat, Dog);', 'Pet'), ['Value']));
t('union', 'block form with members', () => eq(members('public union Pet(Cat, Dog) { public string Describe() => "x"; public int N { get; set; } }', 'Pet'), ['Value', 'Describe', 'N']));
t('union', 'generic union', () => {
  const ty = parseCs('a.cs', 'public union Result<T>(T, Error);').types[0];
  return all(eq(ty.name, 'Result'), eq(ty.generics, ['T']), eq(ty.cases, ['T', 'Error']));
});
t('union', 'nested union in a class', () => eq(names('class Outer { public union U(int, string); public int After {get;set;} }'), ['Outer', 'U']));
t('union', 'member after nested union survives', () => eq(members('class Outer { public union U(int, string); public int After {get;set;} }', 'Outer'), ['After']));
t('union', 'identifier named union is still a field/variable', () => eq(members('class C { int union; public string union2 { get; set; } void M() { var union = 1; } }', 'C'), ['union', 'union2', 'M']));
t('union', 'union as a property name', () => eq(members('class C { public Foo union { get; set; } public int Z; }', 'C'), ['union', 'Z']));
t('union', 'union pattern in a body does not break brace matching', () => eq(members('class C { string M(Pet p) => p switch { Cat c => "c", Dog d => "d" }; public int After; }', 'C'), ['M', 'After']));

// ---- closed
t('closed', 'closed class is an abstract class', () => {
  const ty = parseCs('a.cs', 'public closed class Shape {}').types[0];
  return all(eq(ty.name, 'Shape'), eq(ty.kind, 'class'), eq(ty.isAbstract, true, 'abstract'), eq(ty.isClosed, true, 'closed'));
});
t('closed', 'closed hierarchy: derived types indexed', () => eq(names('public closed class Shape {}\npublic sealed class Circle : Shape { public double R {get;set;} }\npublic sealed class Sq : Shape {}'), ['Shape', 'Circle', 'Sq']));
t('closed', 'closed + partial + record', () => eq(names('public closed partial record Expr; public record Num(int V) : Expr;'), ['Expr', 'Num']));
t('closed', 'closed members keep their bases', () => eq(parseCs('a.cs', 'public closed class Vm : ObservableObject { public string Name {get;set;} }').types[0].bases, ['ObservableObject']));
t('closed', 'a field named closed is not a modifier', () => eq(members('class C { public bool closed; private int closed2 = 1; public void Close() {} }', 'C'), ['closed', 'closed2', 'Close']));
t('closed', 'property named closed', () => eq(members('class C { public bool closed { get; set; } public int Z { get; } }', 'C'), ['closed', 'Z']));
t('closed', 'closed in the middle of modifiers', () => eq(names('internal closed abstract class Q {}'), ['Q']));

// ---- extension blocks (C# 14)
const EXT = `public static class E {
  extension(string s) {
    public int Len => s.Length;
    public string this[int i] => s;
    public bool IsBlank() => string.IsNullOrWhiteSpace(s);
    public static string Empty => "";
  }
  public static int Plain(this string s) => 1;
  extension<T>(IEnumerable<T> source) where T : class {
    public int Count2 => source.Count();
  }
  extension(Customer) { public static Customer Anonymous => new(); }
  public static int AfterBlocks { get; set; }
}
public class Customer { public string Name { get; set; } }`;
const extInfo = parseCs('e.cs', EXT);
const eT = extInfo.types.find((x) => x.name === 'E');
t('extension', 'not a member named extension', () => eq(eT?.members.some((m) => m.name === 'extension'), false));
t('extension', 'members inside the block are indexed', () => eq(eT?.members.filter((m) => m.extensionOf).map((m) => m.name), ['Len', 'this[]', 'IsBlank', 'Empty', 'Count2', 'Anonymous']));
t('extension', 'receiver text', () => eq(eT?.members.filter((m) => m.extensionOf).map((m) => m.extensionOf), ['string', 'string', 'string', 'string', 'IEnumerable<T>', 'Customer']));
t('extension', 'extension indexer is an indexer', () => eq(eT?.members.find((m) => m.name === 'this[]')?.kind, 'indexer'));
t('extension', 'declarations after the blocks survive', () => ok(eT?.members.some((m) => m.name === 'AfterBlocks') && extInfo.types.some((x) => x.name === 'Customer'), 'AfterBlocks + Customer'));
t('extension', 'classic this-extension method still a method', () => eq(eT?.members.find((m) => m.name === 'Plain')?.extensionOf, undefined));
t('extension', 'TypeQuery: string gets extension members', () => {
  const idx = new CsIndex();
  idx.setFile('e.cs', EXT, '1');
  idx.setFile('s.cs', 'public class Str { }', '1');
  return eq(idx.extensionMembersFor('string').map((m) => m.name), ['Len', 'this[]', 'IsBlank', 'Empty']);
});
t('extension', 'TypeQuery: Customer lists Name + static Anonymous, static class does not own the extension members', () => {
  const idx = new CsIndex();
  idx.setFile('e.cs', EXT, '1');
  const q = new TypeQuery(idx);
  const cust = q.findType('Customer')!;
  const e = q.findType('E')!;
  return all(eq(q.membersOf(cust).map((m) => m.member.name).sort(), ['Anonymous', 'Name']), eq(q.membersOf(e).some((m) => m.member.name === 'Len'), false, 'E owns Len'));
});
t('extension', 'extension on a base class reaches derived types', () => {
  const idx = new CsIndex();
  idx.setFile('e.cs', 'static class X { extension(VmBase b) { public string Title => ""; } }\nclass VmBase {}\nclass Vm : VmBase { public int N {get;set;} }', '1');
  const q = new TypeQuery(idx);
  return eq(q.membersOf(q.findType('Vm')!).map((m) => m.member.name).sort(), ['N', 'Title']);
});
t('extension', 'generic receiver matches by simple name', () => {
  const idx = new CsIndex();
  idx.setFile('e.cs', 'static class X { extension<T>(List<T> l) { public int Last2 => 0; } }', '1');
  return eq(idx.extensionMembersFor('List').map((m) => m.name), ['Last2']);
});
t('extension', 'removing the file removes the extension members', () => {
  const idx = new CsIndex();
  idx.setFile('e.cs', EXT, '1');
  idx.removeFile('e.cs');
  return eq(idx.extensionMembersFor('string'), []);
});
t('extension', 'a member called extension still parses', () => eq(members('class C { public int extension { get; set; } public int extension2() => 1; }', 'C'), ['extension', 'extension2']));
t('extension', 'method named extension( in a class is a method', () => eq(members('class C { void extension(int a) { } public int After; }', 'C'), ['extension', 'After']));

// ---- field keyword, with(...), partial ctor/event, null-conditional assignment, labeled break, other C# 14/15 syntax
t('field', 'field keyword in accessors', () => eq(members('class C { public int X { get => field; set => field = value; } public string Y { get; set { field = value?.Trim(); } } public int Z; }', 'C'), ['X', 'Y', 'Z']));
t('field', 'field accessors keep canWrite', () => {
  const m = parseCs('a.cs', 'class C { public int X { get => field; set => field = value; } }').types[0].members[0];
  return all(eq(m.canRead, true), eq(m.canWrite, true));
});
t('field', 'property with only get using field', () => eq(parseCs('a.cs', 'class C { public int X { get => field ?? 3; } }').types[0].members[0].canWrite, false));
t('field', 'a real field named field', () => eq(members('class C { private int field; public int Foo => field; }', 'C'), ['field', 'Foo']));
t('with', 'collection expression with(...) arguments', () => eq(members('class C { public List<int> L { get; } = [with(capacity: 10), 1, 2]; public int After; void M() { List<int> x = [with(5), ..L]; } }', 'C'), ['L', 'After', 'M']));
t('with', 'with-expression on records', () => eq(members('class C { Foo M(Foo f) => f with { A = 1 }; public int After; }', 'C'), ['M', 'After']));
t('partial', 'partial constructor', () => eq(members('partial class C { public partial C(int a); public int After; }', 'C'), ['C', 'After']));
t('partial', 'partial constructor is a ctor', () => eq(parseCs('a.cs', 'partial class C { public partial C(int a); }').types[0].members[0].kind, 'ctor'));
t('partial', 'partial constructor implementation', () => eq(members('partial class C { public partial C(int a) { _a = a; } int _a; }', 'C'), ['C', '_a']));
t('partial', 'partial event', () => eq(parseCs('a.cs', 'partial class C { public partial event EventHandler Changed; public int After; }').types[0].members.map((m) => `${m.kind}:${m.name}`), ['event:Changed', 'field:After']));
t('partial', 'partial event implementation with add/remove', () => eq(members('partial class C { public partial event EventHandler Changed { add { h += value; } remove { h -= value; } } int h; }', 'C'), ['Changed', 'h']));
t('body', 'null-conditional assignment in bodies', () => eq(members('class C { void M(C? c) { c?.X = 1; c?.Items[0] += 2; } public int After; }', 'C'), ['M', 'After']));
t('body', 'labeled break/continue', () => eq(members('class C { void M() { outer: for (int i = 0; i < 3; i++) { inner: foreach (var x in L) { if (x > 1) break outer; continue inner; } } } public int After; }', 'C'), ['M', 'After']));
t('body', 'labeled while with braces in strings', () => eq(members('class C { void M() { lbl: while (true) { var s = "}"; break lbl; } } public int After; }', 'C'), ['M', 'After']));
t('body', 'extension indexer + field-backed property together', () => eq(names('static class X { extension(string s) { public char this[Index i] => s[i]; } }\nclass After { }'), ['X', 'After']));
t('body', 'lambda parameters with modifiers / default values', () => eq(members('class C { Action<int> a = (int x = 1) => { }; public int After; }', 'C'), ['a', 'After']));
t('body', 'file-based app directives are skipped', () => eq(names('#!/usr/bin/dotnet run\n#:package Newtonsoft.Json@13.0.3\n#:sdk Microsoft.NET.Sdk.Web\n#:property LangVersion=preview\nclass P { public int V {get;set;} }'), ['P']));
t('body', 'top-level statements before a type', () => eq(names('Console.WriteLine("hi");\nvar x = new P();\nclass P {}'), ['P']));
t('body', 'binding path sees a view model using several C# 15 constructs', () => {
  const src = `namespace Vm;\npublic closed class Base : ObservableObject {}\npublic union Pet(Cat, Dog);\npublic sealed partial class Main : Base { public Pet Current { get => field; set => SetProperty(ref field, value); } public ObservableCollection<string> Items { get; } = [with(capacity: 4), "a"]; [RelayCommand] void Save() {} }\nstatic class Ext { extension(Main m) { public string Caption => "x"; } }`;
  const idx = new CsIndex();
  idx.setFile('vm.cs', src, '1');
  const q = new TypeQuery(idx);
  const names2 = q.membersOf(q.findType('Vm.Main')!).map((m) => m.member.name);
  return all(ok(['Current', 'Items', 'SaveCommand', 'Caption'].every((n) => names2.includes(n)), `members incl. generated + extension: ${names2.join(',')}`), ok(q.findType('Vm.Pet'), 'Pet indexed'));
});

finish('W5 C# 14/15 index');
