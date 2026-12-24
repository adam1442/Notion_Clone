/** Pure self-check suite for namespaces, TFMs, templates and legacy edits (runs in the browser on #/dev/project and in Node). */
import { addItemsToLegacyProject, specFor } from '@/features/project/legacyProjectEdit';
import { composeNamespace, decideNamespaceStyle, folderSegments, implicitUsingsFor, isValidIdentifier, namespaceForDir, sanitizeIdentifier, sanitizeNamespace } from '@/features/project/namespace';
import { parseTfm } from '@/features/project/tfm';
import { applyConditionals, renderText, type RenderContext } from '@/features/project/templates/render';

export interface TestResult { name: string; ok: boolean; detail?: string }

export function check(out: TestResult[], name: string, actual: unknown, expected: unknown): void {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  out.push(a === e ? { name, ok: true } : { name, ok: false, detail: `expected ${e}, got ${a}` });
}

const ctx = (o: Partial<RenderContext> = {}): RenderContext => ({
  name: 'Foo', namespace: 'My.App', style: 'file-scoped', flags: {}, vars: {}, usings: [], implicit: new Set(), indent: '    ', eol: '\n', ...o,
});

export function runNamespaceTests(): TestResult[] {
  const t: TestResult[] = [];
  const ns = (target: string, root = 'SampleApp', dir = 'C:/P/src/App'): string => namespaceForDir({ projectDir: dir, rootNamespace: root, targetDir: target });
  check(t, 'ns: project root', ns('C:/P/src/App'), 'SampleApp');
  check(t, 'ns: nested folders', ns('C:/P/src/App/Services/Data'), 'SampleApp.Services.Data');
  check(t, 'ns: Persian + space folder', ns('C:/P/src/App/Services/Persian نمونه'), 'SampleApp.Services.Persian_نمونه');
  check(t, 'ns: pure Persian folder', ns('C:/P/src/App/خدمات/مدل‌ها'), 'SampleApp.خدمات.مدل‌ها');
  check(t, 'ns: ZWNJ kept', sanitizeIdentifier('سلام\u200cدنیا'), 'سلام\u200cدنیا');
  check(t, 'ns: keyword escaped with @', ns('C:/P/src/App/class/event'), 'SampleApp.@class.@event');
  check(t, 'ns: dash/dot/space → _', ns('C:/P/src/App/My-Folder.v2 x'), 'SampleApp.My_Folder_v2_x');
  check(t, 'ns: leading digit', ns('C:/P/src/App/2024/Reports'), 'SampleApp._2024.Reports');
  check(t, 'ns: Persian digit start', sanitizeIdentifier('۱۲۳'), '_۱۲۳');
  check(t, 'ns: bin/obj skipped', ns('C:/P/src/App/obj/Debug'), 'SampleApp.Debug');
  check(t, 'ns: top-level Properties skipped', ns('C:/P/src/App/Properties'), 'SampleApp');
  check(t, 'ns: nested Properties kept', ns('C:/P/src/App/Domain/Properties'), 'SampleApp.Domain.Properties');
  check(t, 'ns: NFC normalisation', sanitizeIdentifier('e\u0301cole'), '\u00e9cole');
  check(t, 'ns: empty segment', sanitizeIdentifier('...'), '___');
  check(t, 'ns: root keeps dots, escapes keywords', sanitizeNamespace('My.App.event'), 'My.App.@event');
  check(t, 'ns: root with dashes', sanitizeNamespace('My-App Name'), 'My_App_Name');
  check(t, 'ns: compose', composeNamespace('A.B', ['x y', 'return']), 'A.B.x_y.@return');
  check(t, 'ns: outside project', folderSegments('C:/P/src/App', 'C:/P/src/Other'), []);
  check(t, 'id: valid', [isValidIdentifier('Foo'), isValidIdentifier('نمونه'), isValidIdentifier('1a'), isValidIdentifier('class'), isValidIdentifier('_x1')], [true, true, false, false, true]);

  check(t, 'style: editorconfig block wins on net11', decideNamespaceStyle('block_scoped', ['net11.0']), 'block-scoped');
  check(t, 'style: editorconfig file wins on net48', decideNamespaceStyle('file_scoped', ['v4.8']), 'file-scoped');
  check(t, 'style: net11 default', decideNamespaceStyle(undefined, ['net11.0']), 'file-scoped');
  check(t, 'style: future net99.1', decideNamespaceStyle(undefined, ['net99.1']), 'file-scoped');
  check(t, 'style: net6', decideNamespaceStyle(undefined, ['net6.0']), 'file-scoped');
  check(t, 'style: net5 → block', decideNamespaceStyle(undefined, ['net5.0']), 'block-scoped');
  check(t, 'style: netcoreapp3.1 → block', decideNamespaceStyle(undefined, ['netcoreapp3.1']), 'block-scoped');
  check(t, 'style: net48 → block', decideNamespaceStyle(undefined, ['net48']), 'block-scoped');
  check(t, 'style: multi-target with net48 → block', decideNamespaceStyle(undefined, ['net8.0', 'net48']), 'block-scoped');
  check(t, 'style: LangVersion 9 → block', decideNamespaceStyle(undefined, ['net8.0'], '9.0'), 'block-scoped');
  check(t, 'style: LangVersion 10 on net48 → file', decideNamespaceStyle(undefined, ['net48'], '10'), 'file-scoped');
  check(t, 'style: LangVersion latest', decideNamespaceStyle(undefined, ['net48'], 'latest'), 'file-scoped');
  check(t, 'style: editorconfig with severity suffix', decideNamespaceStyle('file_scoped', ['net6.0']), 'file-scoped');

  check(t, 'tfm: net11.0', parseTfm('net11.0'), { raw: 'net11.0', family: 'net', major: 11, minor: 0 });
  check(t, 'tfm: net12.3-windows10.0.19041', parseTfm('net12.3-windows10.0.19041').platform, 'windows10.0.19041');
  check(t, 'tfm: net48', [parseTfm('net48').family, parseTfm('net48').major, parseTfm('net48').minor], ['netframework', 4, 8]);
  check(t, 'tfm: v4.8', parseTfm('v4.8').family, 'netframework');
  check(t, 'tfm: netstandard2.1', parseTfm('netstandard2.1').family, 'netstandard');
  check(t, 'tfm: netcoreapp3.1', parseTfm('netcoreapp3.1').family, 'netcoreapp');

  check(t, 'implicit usings: web', implicitUsingsFor({ sdk: 'Microsoft.NET.Sdk.Web', implicitUsings: true, usings: [] }).has('Microsoft.AspNetCore.Builder'), true);
  check(t, 'implicit usings: disabled', implicitUsingsFor({ implicitUsings: false, usings: ['X.Y'] }).has('System'), false);
  return t;
}

export function runTemplateTests(): TestResult[] {
  const t: TestResult[] = [];
  const body = '$USINGS$\n$NS_OPEN$\npublic class $CLASS$\n{\n    $END$\n}\n$NS_CLOSE$\n';
  const fs = renderText(body, ctx());
  check(t, 'render: file-scoped', fs.text, 'namespace My.App;\n\npublic class Foo\n{\n    \n}\n');
  check(t, 'render: caret at $END$', fs.caret, { line: 5, column: 5 });
  const bs = renderText(body, ctx({ style: 'block-scoped' }));
  check(t, 'render: block-scoped re-indents', bs.text, 'namespace My.App\n{\n    public class Foo\n    {\n        \n    }\n}\n');
  check(t, 'render: CRLF', renderText(body, ctx({ eol: '\r\n' })).text.includes('\r\n\r\npublic'), true);
  const withUsings = renderText(body, ctx({ usings: ['System', 'Microsoft.AspNetCore.Mvc', 'System.Linq'], implicit: new Set(['System']) }));
  check(t, 'render: usings omit implicit, System first', withUsings.text.split('\n').slice(0, 3), ['using System.Linq;', 'using Microsoft.AspNetCore.Mvc;', '']);
  check(t, 'render: Persian class name', renderText('class $CLASS$ // $FILE$', ctx({ name: 'مشتری جدید' })).text, 'class مشتری_جدید // مشتری جدید\n');
  check(t, 'render: keyword class name', renderText('class $CLASS$', ctx({ name: 'event' })).text, 'class @event\n');
  check(t, 'cond: #if / #else', applyConditionals('a\n#if NULLABLE\nb\n#else\nc\n#endif\nd', { NULLABLE: true }), 'a\nb\nd');
  check(t, 'cond: negation + nesting', applyConditionals('#if !X\n#if Y\n1\n#endif\n2\n#endif', { Y: true }), '1\n2');
  check(t, 'cond: nested inactive', applyConditionals('#if X\n#if Y\n1\n#endif\n#endif\n3', { Y: true }), '3');
  check(t, 'vars: YEAR/DATE', renderText('$YEAR$|$DATE$', ctx({ now: new Date(2026, 0, 5) })).text, '2026|2026-01-05\n');
  check(t, 'vars: custom', renderText('$PROJECT$ $TFM$', ctx({ vars: { PROJECT: 'App', TFM: 'net11.0' } })).text, 'App net11.0\n');

  const legacy = '<?xml version="1.0" encoding="utf-8"?>\r\n<Project ToolsVersion="15.0">\r\n  <ItemGroup>\r\n    <Compile Include="Class1.cs" />\r\n    <Compile Include="Properties\\AssemblyInfo.cs" />\r\n  </ItemGroup>\r\n  <Import Project="$(MSBuildToolsPath)\\Microsoft.CSharp.targets" />\r\n</Project>\r\n';
  const a = addItemsToLegacyProject(legacy, [specFor('Services/Foo.cs')]);
  check(t, 'legacy: Compile added after last, CRLF kept', a.text.split('\r\n')[5], '    <Compile Include="Services\\Foo.cs" />');
  check(t, 'legacy: no bare LF introduced', /[^\r]\n/.test(a.text), false);
  const b = addItemsToLegacyProject(legacy, [specFor('MainWindow.xaml'), specFor('MainWindow.xaml.cs', 'MainWindow.xaml')]);
  check(t, 'legacy: xaml Page + DependentUpon', b.added.filter((l) => l.startsWith('<DependentUpon>')), ['<DependentUpon>MainWindow.xaml</DependentUpon>']);
  check(t, 'legacy: idempotent', addItemsToLegacyProject(a.text, [specFor('Services/Foo.cs')]).text, a.text);
  const noCompile = addItemsToLegacyProject('<Project>\n  <PropertyGroup/>\n</Project>\n', [specFor('A.cs')]);
  check(t, 'legacy: creates ItemGroup', noCompile.text, '<Project>\n  <PropertyGroup/>\n  <ItemGroup>\n    <Compile Include="A.cs" />\n  </ItemGroup>\n</Project>\n');
  return t;
}
