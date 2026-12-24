// Round-trip self-checks of MsbuildXmlEditor. Run: node scripts/run-ts-check.mjs tests/suites (via tests/suites.test.ts)
import { MsbuildXmlEditor } from '../../src/features/project/msbuildxml/editor';
import { scanXml } from '../../src/features/project/msbuildxml/scan';
import { analyzeMsbuild } from '../../src/features/project/msbuildxml/lang/analyze';
import { cursorContext, referenceAt } from '../../src/features/project/msbuildxml/lang/context';
import { jsonContextAt } from '../../src/features/project/launch/jsonEdit';
import { setJsonProperty, removeJsonProperty, scanJson } from '../../src/features/project/launch/jsonEdit';

let pass = 0;
let fail = 0;
const ok = (name: string, cond: boolean, extra = ''): void => {
  if (cond) pass++; else { fail++; console.log('FAIL', name, extra); }
};
const eq = (name: string, a: string, b: string): void => ok(name, a === b, `\n--- got\n${JSON.stringify(a)}\n--- want\n${JSON.stringify(b)}`);

const base = `<Project Sdk="Microsoft.NET.Sdk">
  <!-- keep me -->
  <PropertyGroup>
    <OutputType>WinExe</OutputType>
    <TargetFramework>net8.0-windows</TargetFramework><!-- tail -->
    <Description>سلام
دنیا</Description>
    <Empty />
  </PropertyGroup>

  <PropertyGroup Condition="'$(Configuration)'=='Release'">
    <Optimize>true</Optimize>
  </PropertyGroup>

  <ItemGroup>
    <PackageReference Include="Serilog"   Version="3.0.0" />
    <!-- c -->
    <None Update="a.txt">
      <CopyToOutputDirectory>Always</CopyToOutputDirectory>
    </None>
  </ItemGroup>
</Project>
`;
const crlf = (s: string): string => s.replace(/\n/g, '\r\n');

// identity: no-op edits never touch the file
for (const t of [base, crlf(base), `\ufeff${base}`]) {
  const e = new MsbuildXmlEditor(t);
  const r = e.setProperty('OutputType', 'WinExe');
  ok('no-op set', r.ok && !r.changed && e.text === t);
}

// set existing keeps everything else
{
  const e = new MsbuildXmlEditor(base);
  e.setProperty('OutputType', 'Exe');
  eq('set existing', e.text, base.replace('<OutputType>WinExe', '<OutputType>Exe'));
}
// self-closing property becomes element
{
  const e = new MsbuildXmlEditor(base);
  e.setProperty('Empty', 'x');
  ok('selfclosing → element', e.text.includes('<Empty>x</Empty>') && !e.text.includes('<Empty />'));
}
// add new property to the unconditional group, CRLF kept
{
  const e = new MsbuildXmlEditor(crlf(base));
  e.setProperty('Nullable', 'enable');
  ok('CRLF add', e.text.includes('<Nullable>enable</Nullable>') && !/[^\r]\n/.test(e.text));
  ok('inserted at group end', e.text.indexOf('<Nullable>') > e.text.indexOf('<Empty />') && e.text.indexOf('<Nullable>') < e.text.indexOf('</PropertyGroup>'));
  const lines = e.text.split('\r\n');
  ok('indent copied', lines.some((l) => l === '    <Nullable>enable</Nullable>'));
}
// BOM preserved; Persian preserved
{
  const e = new MsbuildXmlEditor(`\ufeff${base}`);
  e.setProperty('Nullable', 'enable');
  ok('BOM kept', e.text.charCodeAt(0) === 0xfeff);
  ok('Persian kept', e.text.includes('سلام\nدنیا'));
}
// never merge into a conditional group: Optimize exists only in the Release group → new unconditional property
{
  const e = new MsbuildXmlEditor(base);
  e.setProperty('Optimize', 'false');
  ok('conditional untouched', e.text.includes('<Optimize>true</Optimize>') && e.text.includes('<Optimize>false</Optimize>'));
  const props = e.properties().filter((p) => p.name === 'Optimize');
  ok('two Optimize props, one conditional', props.length === 2 && props.filter((p) => p.conditional).length === 1);
}
// explicit condition targets the conditional group
{
  const e = new MsbuildXmlEditor(base);
  e.setProperty('Optimize', 'false', { condition: "'$(Configuration)'=='Release'" });
  ok('explicit condition edits that group', e.text.includes('<Optimize>false</Optimize>') && !e.text.includes('<Optimize>true</Optimize>'));
}
// remove property and empty group
{
  const e = new MsbuildXmlEditor(base);
  e.removeProperty('Optimize', { condition: "'$(Configuration)'=='Release'" });
  ok('empty conditional group removed', !e.text.includes('Release') && scanXml(e.text).issues.length === 0);
  ok('no double blank line', !/\n\n\n/.test(e.text), JSON.stringify(e.text));
}
// create group when missing
{
  const e = new MsbuildXmlEditor('<Project Sdk="Microsoft.NET.Sdk">\n  <ItemGroup>\n    <Compile Include="a.cs" />\n  </ItemGroup>\n</Project>\n');
  e.setProperty('LangVersion', 'latest');
  ok('group created first', e.text.indexOf('<PropertyGroup>') < e.text.indexOf('<ItemGroup>') && scanXml(e.text).issues.length === 0, e.text);
}
// self-closing root
{
  const e = new MsbuildXmlEditor('<Project Sdk="Microsoft.NET.Sdk" />');
  const r = e.setProperty('X', '1');
  ok('self-closing root', r.ok && scanXml(e.text).issues.length === 0 && e.text.includes('<X>1</X>'), e.text);
}
// items
{
  const e = new MsbuildXmlEditor(base);
  const r = e.addItem('PackageReference', 'Include', 'Newtonsoft.Json', [['Version', '13.0.3']]);
  ok('add package', r.changed && e.text.includes('<PackageReference Include="Newtonsoft.Json" Version="13.0.3" />'));
  ok('added into existing group', e.items('PackageReference').length === 2 && e.root !== undefined && e.scan.root!.children.filter((c) => c.lname === 'itemgroup').length === 1);
  ok('duplicate refused', !e.addItem('PackageReference', 'Include', 'newtonsoft.json').ok);
  e.updateItem('PackageReference', 'Include', 'Serilog', { Version: '4.0.0', PrivateAssets: 'all' });
  ok('update version in place', e.text.includes('<PackageReference Include="Serilog"   Version="4.0.0" PrivateAssets="all" />'), e.text);
  e.updateItem('None', 'Update', 'a.txt', { CopyToOutputDirectory: 'PreserveNewest' });
  ok('update child metadata', e.text.includes('<CopyToOutputDirectory>PreserveNewest</CopyToOutputDirectory>'));
  e.updateItem('PackageReference', 'Include', 'Serilog', { PrivateAssets: null });
  ok('remove attribute', !e.text.includes('PrivateAssets'));
  e.removeItem('PackageReference', 'Include', 'Newtonsoft.Json');
  ok('remove item leaves no blank line', !e.text.includes('Newtonsoft') && !/\n\s*\n\s*<!-- c -->/.test(e.text));
  e.updateItem('Compile', 'Include', 'x', { Link: 'y' });
  ok('missing item reported', !e.updateItem('Compile', 'Include', 'x', { Link: 'y' }).ok);
}
// element metadata on a self-closing item
{
  const e = new MsbuildXmlEditor('<Project>\n  <ItemGroup>\n    <None Include="a.txt" />\n  </ItemGroup>\n</Project>');
  e.updateItem('None', 'Include', 'a.txt', { CopyToOutputDirectory: 'Always' });
  eq('self-closing item + metadata', e.text, '<Project>\n  <ItemGroup>\n    <None Include="a.txt">\n      <CopyToOutputDirectory>Always</CopyToOutputDirectory>\n    </None>\n  </ItemGroup>\n</Project>');
}
// last item removal removes the group, other groups untouched
{
  const e = new MsbuildXmlEditor('<Project>\n  <ItemGroup>\n    <A Include="1" />\n  </ItemGroup>\n\n  <ItemGroup>\n    <B Include="2" />\n  </ItemGroup>\n</Project>\n');
  e.removeItem('A', 'Include', '1');
  eq('group removed with blank line', e.text, '<Project>\n  <ItemGroup>\n    <B Include="2" />\n  </ItemGroup>\n</Project>\n');
}
// tabs
{
  const e = new MsbuildXmlEditor('<Project>\n\t<PropertyGroup>\n\t\t<A>1</A>\n\t</PropertyGroup>\n</Project>');
  e.setProperty('B', '2');
  ok('tabs imitated', e.text.includes('\n\t\t<B>2</B>'));
}
// entities
{
  const e = new MsbuildXmlEditor('<Project><PropertyGroup><A>1</A></PropertyGroup></Project>');
  e.setProperty('A', 'a<b&c');
  ok('encoded', e.text.includes('a&lt;b&amp;c') && e.getProperty('A') === 'a<b&c');
}
// malformed XML refused
{
  const e = new MsbuildXmlEditor('<Project><PropertyGroup></Project>');
  ok('malformed refused', !e.setProperty('A', '1').ok);
}

// JSON editing
{
  const t = '{\n  // c\n  "profiles": {\n    "A": {\n      "commandName": "Project", // x\n      "applicationUrl": "http://localhost:5000"\n    }\n  }\n}\n';
  const r1 = setJsonProperty(t, ['profiles', 'A', 'commandLineArgs'], '--x');
  ok('json add prop', r1.includes('"commandLineArgs": "--x"') && r1.includes('// c') && r1.includes('// x') && scanJson(r1).errors.length === 0, r1);
  const r2 = setJsonProperty(t, ['profiles', 'A', 'applicationUrl'], 'http://localhost:6000');
  eq('json replace value', r2, t.replace('5000', '6000'));
  const r3 = removeJsonProperty(t, ['profiles', 'A', 'applicationUrl']);
  ok('json remove prop', !r3.includes('applicationUrl') && scanJson(r3).errors.length === 0, r3);
  const r4 = setJsonProperty(t, ['profiles', 'B'], { commandName: 'Project' });
  ok('json add object', r4.includes('"B": {') && scanJson(r4).errors.length === 0, r4);
  const r5 = setJsonProperty('{}', ['profiles', 'A', 'x'], true);
  ok('json from empty', scanJson(r5).errors.length === 0 && r5.includes('"x": true'), r5);
}

// Diagnostics
{
  const opts = { isProject: true, cpm: false, inherited: new Set<string>(), hintUnknownProperties: false, hintNullable: true };
  const bad = '<Project Sdk="Microsoft.NET.Sdk">\n  <PropertyGroup>\n    <Nullable>enabled</Nullable>\n    <UseWPF>true</UseWPF>\n    <TargetFramework>net8.0</TargetFramework>\n    <Optimize>true</Optimize>\n    <Optimize>false</Optimize>\n  </PropertyGroup>\n  <ItemGroup>\n    <PackageReference Include="X" />\n  </ItemGroup>\n</Project>';
  const codes = analyzeMsbuild(bad, opts).map((f) => f.code).sort().join(',');
  eq('diagnostics', codes, 'duplicate,nover,value,wpf');
  const none = analyzeMsbuild('<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup /></Project>', opts).map((f) => f.code).sort().join(',');
  eq('missing tfm + nullable hint', none, 'nullable,tfm');
  ok('inherited tfm suppresses', !analyzeMsbuild('<Project Sdk="Microsoft.NET.Sdk"></Project>', { ...opts, inherited: new Set(['targetframework']) }).some((f) => f.code === 'tfm'));
  ok('cpm flags Version', analyzeMsbuild('<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><TargetFramework>net8.0</TargetFramework></PropertyGroup><ItemGroup><PackageReference Include="A" Version="1" /></ItemGroup></Project>', { ...opts, cpm: true }).some((f) => f.code === 'cpmver'));
  ok('unknown sdk', analyzeMsbuild('<Project Sdk="Microsoft.NET.Sdk.Foo"></Project>', opts).some((f) => f.code === 'sdk'));
  ok('malformed xml', analyzeMsbuild('<Project><PropertyGroup></Project>', opts).some((f) => f.code === 'xml'));
}
// Cursor contexts
{
  const t = '<Project>\n  <PropertyGroup>\n    <Nu';
  const c1 = cursorContext(t, t.length);
  ok('tag name ctx', c1.kind === 'tagName' && c1.prefix === 'Nu' && c1.parent?.lname === 'propertygroup');
  const t2 = '<Project>\n  <ItemGroup>\n    <PackageReference Include="Ser';
  const c2 = cursorContext(t2, t2.length);
  ok('attr value ctx', c2.kind === 'attrValue' && c2.attr === 'Include' && c2.prefix === 'Ser' && c2.element === 'PackageReference');
  const t3 = '<Project>\n  <PropertyGroup>\n    <Nullable>en';
  const c3 = cursorContext(t3, t3.length);
  ok('text ctx', c3.kind === 'text' && c3.element?.lname === 'nullable' && c3.prefix === 'en');
  const c4 = cursorContext('<Project Sdk="x" ', 17);
  ok('attr name ctx', c4.kind === 'attrName');
  ok('reference', referenceAt('<A>$(Foo)</A>', 6)?.name === 'Foo');
  const j = '{\n  "profiles": {\n    "A": {\n      "commandName": "Project",\n      \n    }\n  }\n}';
  const jc = jsonContextAt(j, j.indexOf('      \n') + 6);
  ok('json key ctx', jc.position === 'key' && jc.path.join('/') === 'profiles/A' && jc.siblings.includes('commandName'), JSON.stringify(jc));
}

console.log(`${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
