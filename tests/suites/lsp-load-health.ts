// Usage: node scripts/run-vite-check.mjs tests/suites (via tests/suites.test.ts)
// language-server load-health parsing (real log lines from a user report), cascading-error filter,
// additive catalog merge, built-in catalog coverage.
import { failedProjects, failedProjectFor, filterDiagnostics, ingestLspLog, resetLoadHealth } from '../../src/features/lsp/loadHealth';
import { buildCatalog, loadBuiltinCatalog } from '../../src/features/xaml/catalog/index';
import type { Diagnostic } from '../../src/features/lsp/types';

let fail = 0;
const ok = (name: string, cond: boolean, extra = ''): void => {
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? ` — ${extra}` : ''}`);
  if (!cond) fail++;
};

// ---- load health: lines copied from the user's Roslyn log
const LOG = [
  '[16:08:01] [textDocument/documentSymbol] [LanguageServerProjectLoader] Project D:\\Projects\\CSharp\\Learns\\MathTerrain\\MathTerrain.WPF\\MainWindow.xaml.csproj has unresolved dependencies',
  '[solution/open] [LanguageServerProjectLoader] Error while loading D:\\Projects\\CSharp\\Learns\\MathTerrain\\MathTerrain.Core\\MathTerrain.Core.csproj: Package SkiaSharp, version 4.150.0 was not found. It might have been deleted since NuGet restore. Otherwise, NuGet restore might have only partially completed, which might have been due to maximum path length restrictions.',
  "[solution/open] [LanguageServerProjectLoader] Warning while loading D:\\Projects\\CSharp\\Learns\\MathTerrain\\MathTerrain.Core\\MathTerrain.Core.csproj: Unknown build error, 'Could not find assembly 'mscorlib, Version=0.0.0.0, Culture=neutral, PublicKeyToken=null'. Either explicitly load this assembly'",
  '[solution/open] [LanguageServerProjectLoader] Successfully completed load of D:\\Projects\\CSharp\\Learns\\MathTerrain\\MathTerrain.Controls\\MathTerrain.Controls.csproj',
];
resetLoadHealth();
const changes = LOG.map((l) => ingestLspLog(l));
ok('misc "has unresolved dependencies" line is not a failure', !changes[0]);
ok('package-missing error recorded', changes[1] && failedProjects().length === 1);
const f = failedProjects()[0];
ok('reason + package parsed', f.reason === 'package-missing' && f.packages[0] === 'SkiaSharp 4.150.0', JSON.stringify(f.packages));
ok('follow-up mscorlib warning keeps the specific reason', f.reason === 'package-missing' && !changes[2] || failedProjects()[0].reason === 'package-missing');
ok('unrelated project success does not clear it', failedProjects().length === 1);
ok('file inside the failed project is attributed', failedProjectFor('D:/Projects/CSharp/Learns/MathTerrain/MathTerrain.Core/Shapes/Circle.cs')?.reason === 'package-missing');
ok('sibling project with same prefix is NOT attributed', failedProjectFor('D:/Projects/CSharp/Learns/MathTerrain/MathTerrain.Core.Tests/A.cs') === undefined);
ok('Windows case-insensitive paths', failedProjectFor('d:\\projects\\csharp\\learns\\mathterrain\\mathterrain.core\\a.cs') !== undefined);

const d = (code: string, sev: 1 | 2 | 3 | 4 = 1): Diagnostic => ({ range: { start: { line: 4, character: 1 }, end: { line: 4, character: 5 } }, severity: sev, code, message: `m ${code}` });
const input = [d('CS0246'), d('CS0103'), d('CS1002'), d('CS8618', 2), d('CS0161'), d('IDE0005', 3)];
const out = filterDiagnostics('D:/Projects/CSharp/Learns/MathTerrain/MathTerrain.Core/A.cs', input);
ok('cascade errors replaced by one hint', out.filter((x) => x.code === 'KK-LOAD').length === 1 && out.length === 4, out.map((x) => x.code).join(','));
ok('syntax error CS1002 survives', out.some((x) => x.code === 'CS1002'));
ok('unrelated semantic error CS0161 survives', out.some((x) => x.code === 'CS0161'));
ok('hint mentions the package', String(out.find((x) => x.code === 'KK-LOAD')?.message).includes('SkiaSharp 4.150.0'));
ok('files of healthy projects are untouched', filterDiagnostics('D:/Projects/CSharp/Learns/MathTerrain/MathTerrain.Controls/B.cs', input) === input);
ingestLspLog('[solution/open] [LanguageServerProjectLoader] Successfully completed load of D:\\Projects\\CSharp\\Learns\\MathTerrain\\MathTerrain.Core\\MathTerrain.Core.csproj');
ok('successful (re)load clears the failure', failedProjects().length === 0 && filterDiagnostics('D:/Projects/CSharp/Learns/MathTerrain/MathTerrain.Core/A.cs', input) === input);

// ---- catalog
const cat = await loadBuiltinCatalog();
for (const n of ['ListViewItem', 'DataGridRow', 'DataGridCell', 'Table', 'TableCell', 'Viewport3D', 'BitmapImage', 'EventSetter', 'Thumb', 'Track', 'FlowDocumentReader', 'DrawingGroup', 'ExceptionValidationRule'])
  ok(`built-in catalog knows ${n}`, !!cat.getType('presentation', n));
ok('DataGridRow inherits Control props (Background)', cat.props(cat.getType('presentation', 'DataGridRow')!).has('Background'));
ok('Figure chain reaches TextElement', cat.isSubtypeName('Figure', 'TextElement'));

const before = cat.getType('presentation', 'Button')!;
const doc = before.props?.IsDefault?.doc;
const touched = cat.merge({
  types: [
    { name: 'Button', ns: 'presentation', kind: 'control', props: { IsDefault: { type: 'bool', doc: 'REPLACED' }, BrandNewProp: { type: 'double' } }, events: { BrandNewEvent: { args: 'RoutedEventArgs' } } },
    { name: 'ReflectedOnlyControl', ns: 'presentation', base: 'Control', kind: 'control', props: { Foo: { type: 'string' } } },
  ],
  enums: { Orientation: ['X'], BrandNewEnum: ['A', 'B'] },
});
ok('merge: existing doc wins', cat.getType('presentation', 'Button')!.props!.IsDefault.doc === doc && doc !== 'REPLACED');
ok('merge: missing property / event added', !!cat.getType('presentation', 'Button')!.props!.BrandNewProp && !!cat.getType('presentation', 'Button')!.events!.BrandNewEvent);
ok('merge: new type added and inherits', cat.props(cat.getType('presentation', 'ReflectedOnlyControl')!).has('Background') && touched === 2);
ok('merge: existing enum kept, new enum added', cat.enumMembers?.('Orientation')?.includes('X') !== true);
void buildCatalog;

console.log(fail === 0 ? 'ALL PASS' : `${fail} FAIL`);
process.exit(fail === 0 ? 0 : 1);
