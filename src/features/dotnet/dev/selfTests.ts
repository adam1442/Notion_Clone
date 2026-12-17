/** Pure self-checks for agent 5 (run on `#/dev/dotnet` and in Node via esbuild). No platform imports. */
import { parseAnsi, stripAnsi } from '@/features/run/ansi';
import { detectServerUrl, findLinks, resolveLinkPath } from '@/features/run/logLinks';
import { BuildAccumulator, formatDiagnosticSuffix, parseMsbuildOutput } from '@/features/build/msbuildParser';
import { addPackageReference, readCpmVersion, removeCpmVersion, removePackageReference, setCpmVersion } from '@/features/nuget/cpmEdit';
import { parseNugetConfig, parseOutdatedJson } from '@/features/nuget/outdated';
import { parseTrx, summarize } from '@/features/tests/trx';
import { DEFAULT_FLAGS, dotnetCommands, formatCommandLine, splitArgs } from '../commands';
import { compareVersions, parseGlobalJson, parseInfo, parseRuntimes, parseSdks, resolveSdk, supportedTfms } from '../dotnetInfo';
import { BUILTIN_TEMPLATES, parseDotnetNewList } from '../templateCatalog';

export interface CheckResult { group: string; name: string; ok: boolean; detail?: string }

const eq = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

export function runPureSelfTests(): CheckResult[] {
  const out: CheckResult[] = [];
  const check = (group: string, name: string, cond: boolean, detail?: string): void => {
    out.push({ group, name, ok: cond, detail: cond ? undefined : detail });
  };
  const same = (group: string, name: string, actual: unknown, expected: unknown): void => check(group, name, eq(actual, expected), `expected ${JSON.stringify(expected)}\n   got ${JSON.stringify(actual)}`);

  /* ---------------------------------------------------------------- command builders */
  const g = 'commands';
  const low = { ...DEFAULT_FLAGS, lowMemory: true, maxCpu: 3 };
  const off = { ...DEFAULT_FLAGS, lowMemory: false };
  const b = dotnetCommands.build('A.sln', low, { configuration: 'Release', framework: 'net11.0' });
  same(g, 'build args', b.args, ['build', 'A.sln', '-c', 'Release', '-f', 'net11.0', '-nologo', '-tl:off', '-consoleloggerparameters:ForceNoAlign', '-v:m', '--disable-build-servers', '-nodeReuse:false', '-p:UseSharedCompilation=false', '-m:3']);
  check(g, 'build env disables terminal logger', b.env.MSBUILDTERMINALLOGGER === 'off');
  check(g, 'low-memory off omits server flags', !dotnetCommands.build('A.sln', off).args.some((a) => a.includes('disable-build-servers') || a.startsWith('-m:')));
  check(g, 'restore uses NoSummary', dotnetCommands.restore('A.csproj', off).args.includes('-consoleloggerparameters:NoSummary;ForceNoAlign'));
  same(g, 'run args', dotnetCommands.run('src/App/App.csproj', off, { configuration: 'Debug', framework: 'net11.0', launchProfile: 'http', args: ['--x', 'a b'] }).args, ['run', '--project', 'src/App/App.csproj', '-c', 'Debug', '-f', 'net11.0', '--launch-profile', 'http', '-v:m', '--', '--x', 'a b']);
  check(g, 'run --no-launch-profile', dotnetCommands.run('p.csproj', off, { noLaunchProfile: true }).args.includes('--no-launch-profile'));
  same(g, 'test trx', dotnetCommands.test('T.csproj', off, { trxFile: 'r.trx', filter: 'Category=Fast' }).args.slice(0, 7), ['test', 'T.csproj', '--filter', 'Category=Fast', '--logger', 'trx;LogFileName=r.trx', '-nologo']);
  check(g, 'publish rid', dotnetCommands.publish('A.csproj', off, { runtime: 'win-x64', selfContained: false }).args.join(' ').includes('-r win-x64 --no-self-contained'));
  same(g, 'new', dotnetCommands.new('console', { name: 'App', output: 'src/App', framework: 'net11.0' }).args, ['new', 'console', '-n', 'App', '-o', 'src/App', '-f', 'net11.0']);
  same(g, 'sln add', dotnetCommands.slnAdd('S.sln', ['a.csproj', 'b.csproj']).args, ['sln', 'S.sln', 'add', 'a.csproj', 'b.csproj']);
  same(g, 'add package', dotnetCommands.addPackage('A.csproj', 'Serilog', { version: '4.0.0', noRestore: true }).args, ['add', 'A.csproj', 'package', 'Serilog', '--version', '4.0.0', '--no-restore']);
  same(g, 'remove package', dotnetCommands.removePackage('A.csproj', 'Serilog').args, ['remove', 'A.csproj', 'package', 'Serilog']);
  same(g, 'outdated json', dotnetCommands.listOutdated('A.sln').args, ['list', 'A.sln', 'package', '--outdated', '--format', 'json']);
  same(g, 'splitArgs', splitArgs('-p:A=1 "two words" \'x y\' z'), ['-p:A=1', 'two words', 'x y', 'z']);
  check(g, 'quoting', formatCommandLine({ command: 'dotnet', args: ['build', 'C:/My Dir/a.csproj'] }) === 'dotnet build "C:/My Dir/a.csproj"');

  /* ---------------------------------------------------------------- SDK discovery */
  const d = 'dotnet';
  const sdks = parseSdks('8.0.404 [C:\\Program Files\\dotnet\\sdk]\r\n11.0.100 [C:\\Program Files\\dotnet\\sdk]\r\n9.0.100-rc.2.24474.11 [/usr/share/dotnet/sdk]\r\nwarning: junk\r\n');
  same(d, 'parseSdks', sdks.map((s) => s.version), ['8.0.404', '9.0.100-rc.2.24474.11', '11.0.100']);
  check(d, 'sdk path normalised', sdks[0].path === 'C:/Program Files/dotnet/sdk');
  same(d, 'supportedTfms with SDK 11', supportedTfms(sdks).slice(0, 4), ['net11.0', 'net10.0', 'net9.0', 'net8.0']);
  same(d, 'supportedTfms only SDK 8', supportedTfms(parseSdks('8.0.404 [x]')), ['net8.0', 'net7.0', 'net6.0', 'netstandard2.1', 'netstandard2.0']);
  same(d, 'supportedTfms none', supportedTfms([]), []);
  check(d, 'prerelease < release', compareVersions('9.0.100-rc.2', '9.0.100') < 0 && compareVersions('9.0.100', '8.0.404') > 0);
  same(d, 'parseRuntimes', parseRuntimes('Microsoft.NETCore.App 8.0.11 [C:\\Program Files\\dotnet\\shared\\Microsoft.NETCore.App]').map((r) => [r.name, r.version]), [['Microsoft.NETCore.App', '8.0.11']]);
  same(d, 'parseInfo', parseInfo('.NET SDK:\n Version:           8.0.404\n RID:               win-x64\n Base Path:   C:\\x\\sdk\\8.0.404\\\n').version, '8.0.404');
  check(d, 'parseInfo garbage never throws', eq(parseInfo('¯\\_(ツ)_/¯'), { version: undefined, rid: undefined, basePath: undefined, hostVersion: undefined, osName: undefined, architecture: undefined }));
  const multi = parseSdks('8.0.101 [x]\n8.0.404 [x]\n8.0.300 [x]\n9.0.100 [x]');
  const gj = (v: string, rf: string): ReturnType<typeof resolveSdk> => resolveSdk(multi, parseGlobalJson(`{ // c\n "sdk": { "version": "${v}", "rollForward": "${rf}", }, }`));
  same(d, 'latestPatch same band', gj('8.0.100', 'latestPatch').used?.version, '8.0.101');
  same(d, 'latestPatch missing band warns', gj('8.0.405', 'latestPatch').warning?.includes('not installed'), true);
  same(d, 'latestFeature', gj('8.0.100', 'latestFeature').used?.version, '8.0.404');
  same(d, 'feature picks lowest higher band', gj('8.0.200', 'feature').used?.version, '8.0.300');
  same(d, 'patch exact', gj('8.0.404', 'patch').used?.version, '8.0.404');
  same(d, 'disable missing', gj('8.0.405', 'disable').used, undefined);
  same(d, 'major roll', gj('7.0.100', 'major').used?.version, '8.0.101');
  same(d, 'latestMajor', gj('7.0.100', 'latestMajor').used?.version, '9.0.100');
  same(d, 'no global.json → highest', resolveSdk(multi, null).used?.version, '9.0.100');
  check(d, 'broken global.json → null', parseGlobalJson('{ nope') === null);
  check(d, 'prerelease disallowed', resolveSdk(parseSdks('9.0.100-rc.1 [x]'), { version: '9.0.100-rc.1', rollForward: 'disable', allowPrerelease: false }).used === undefined);

  /* ---------------------------------------------------------------- templates */
  const t = 'templates';
  check(t, 'catalog has required templates', ['console', 'classlib', 'web', 'webapi', 'mvc', 'razor', 'blazor', 'worker', 'xunit', 'nunit', 'mstest', 'wpf', 'winforms', 'sln', 'slnx', 'gitignore', 'editorconfig', 'globaljson'].every((s) => BUILTIN_TEMPLATES.some((x) => x.shortName === s)));
  const list = parseDotnetNewList('These templates matched your input:\n\nTemplate Name        Short Name      Language    Tags\n-------------------  --------------  ----------  ----------------\nConsole App          console         [C#],F#,VB  Common/Console\nClass Library        classlib        [C#],F#,VB  Common/Library\nSolution File        sln,solution    [C#]        Solution\n');
  same(t, 'dotnet new list', list.map((x) => [x.name, x.shortName, x.kind]), [['Console App', 'console', 'project'], ['Class Library', 'classlib', 'project'], ['Solution File', 'sln', 'solution']]);

  /* ---------------------------------------------------------------- MSBuild parser */
  const p = 'msbuild';
  const sample = [
    '  Determining projects to restore...',
    '  Restored C:\\Demo\\My App\\src\\App\\App.csproj (in 312 ms).',
    'C:\\Demo\\My App\\src\\App\\Program.cs(12,35): error CS1002: ; expected [C:\\Demo\\My App\\src\\App\\App.csproj]',
    'C:\\Demo\\My App\\src\\App\\Program.cs(12,35): error CS1002: ; expected [C:\\Demo\\My App\\src\\App\\App.csproj]',
    'C:\\Demo\\SampleSolution\\src\\Lib\\سلام.cs(7,9,7,20): warning CS8618: Non-nullable property \'Name\' must contain a non-null value [C:\\Demo\\SampleSolution\\src\\Lib\\Lib.csproj::TargetFramework=net8.0]',
    'C:\\Demo\\SampleSolution\\src\\Lib\\سلام.cs(7,9,7,20): warning CS8618: Non-nullable property \'Name\' must contain a non-null value [C:\\Demo\\SampleSolution\\src\\Lib\\Lib.csproj::TargetFramework=net11.0]',
    '/home/u/a.cs(3,1): info IDE0005: Using directive is unnecessary. [/home/u/a.csproj]',
    '  Lib -> C:\\Demo\\SampleSolution\\src\\Lib\\bin\\Debug\\net11.0\\Lib.dll',
    'MSBUILD : error MSB1009: Project file does not exist.',
    'error NETSDK1045: The current .NET SDK does not support targeting .NET 12.0. [C:\\x\\a.csproj]',
    'C:\\x\\a.csproj : error NU1101: Unable to find package Foo. No packages exist with this id in source(s): nuget.org [C:\\x\\a.sln]',
    'warning CS1701: Assuming assembly reference [C:\\x\\a.csproj]',
    '',
    'Build FAILED.',
    '    1 Warning(s)',
    '    4 Error(s)',
    'Time Elapsed 00:00:03.45',
  ].join('\r\n');
  const s = parseMsbuildOutput(sample);
  same(p, 'error/warning counts', [s.errorCount, s.warningCount], [4, 2]);
  const cs1002 = s.diagnostics.find((x) => x.code === 'CS1002');
  same(p, 'CS1002 location', [cs1002?.file, cs1002?.line, cs1002?.column], ['C:/Demo/My App/src/App/Program.cs', 12, 35]);
  check(p, 'project suffix with spaces', cs1002?.project === 'C:/Demo/My App/src/App/App.csproj');
  const fa = s.diagnostics.find((x) => x.code === 'CS8618');
  same(p, 'Persian path + range + merged TFMs', [fa?.file, fa?.endColumn, fa?.tfms, fa ? formatDiagnosticSuffix(fa) : ''], ['C:/Demo/SampleSolution/src/Lib/سلام.cs', 20, ['net8.0', 'net11.0'], ' (net8.0, net11.0)']);
  check(p, 'bare MSB code', s.diagnostics.some((x) => x.code === 'MSB1009' && x.severity === 'error' && !x.file));
  check(p, 'NETSDK bare + project', s.diagnostics.some((x) => x.code === 'NETSDK1045' && x.project === 'C:/x/a.csproj'));
  check(p, 'NU with project origin', s.diagnostics.some((x) => x.code === 'NU1101' && x.file === 'C:/x/a.csproj'));
  check(p, 'info severity', s.diagnostics.some((x) => x.code === 'IDE0005' && x.severity === 'info'));
  same(p, 'result + elapsed', [s.result, s.elapsedMs], ['failed', 3450]);
  check(p, 'project list', s.projects.some((x) => x.name === 'App' && x.restored) && s.projects.some((x) => x.name === 'Lib' && !!x.output));
  const acc = new BuildAccumulator({ cwd: 'C:/w' });
  const rel = acc.feed('src\\a.cs(1,2): warning CS0168: The variable \'x\' is declared but never used');
  check(p, 'relative path resolved against cwd', rel.kind === 'diagnostic' && rel.diag.file === 'C:/w/src/a.cs');
  check(p, 'plain text is not a diagnostic', acc.feed('  Determining projects to restore...').kind === 'text');
  check(p, 'success result', parseMsbuildOutput('Build succeeded.\n    0 Warning(s)\n    0 Error(s)\n').result === 'succeeded');

  /* ---------------------------------------------------------------- ANSI + links */
  const a = 'ansi';
  const sp = parseAnsi('\u001b[1;31merr\u001b[0m ok \u001b[38;5;82mgreen\u001b[4m_u\u001b[0m\u001b[38;2;1;2;3mT');
  same(a, 'spans', sp.map((x) => [x.text, x.fg, x.bold, x.underline]), [['err', 1, true, undefined], [' ok ', undefined, undefined, undefined], ['green', '#5fff00', undefined, undefined], ['_u', '#5fff00', undefined, true], ['T', '#010203', undefined, undefined]]);
  same(a, 'strip', stripAnsi('\u001b[32mhello\u001b[0m \u001b]0;title\u0007world\u001b[2K'), 'hello world');
  same(a, 'no-escape fast path', parseAnsi('plain'), [{ text: 'plain' }]);
  const l = 'links';
  const lk = findLinks('  at Program.Main() in C:\\Demo\\SampleSolution\\src\\App\\Program.cs:line 12 see C:/x/y.cs:12:5, https://a.b/c?d=1). and /home/u/سلام.cs:9');
  same(l, 'links', lk.map((x) => [x.kind, x.path ?? x.url, x.line, x.column]), [['file', 'C:/Demo/SampleSolution/src/App/Program.cs', 12, undefined], ['file', 'C:/x/y.cs', 12, 5], ['url', 'https://a.b/c?d=1', undefined, undefined], ['file', '/home/u/سلام.cs', 9, undefined]]);
  const ms = findLinks('C:\\My Dir\\src\\Program.cs(12,35): error CS1002: ; expected');
  same(l, 'msbuild link with spaces', [ms[0]?.path, ms[0]?.line, ms[0]?.column], ['C:/My Dir/src/Program.cs', 12, 35]);
  same(l, 'file uri', findLinks('open file:///C:/a/%D8%B3.cs now')[0]?.path, 'C:/a/س.cs');
  same(l, 'no false positives', findLinks('Version 1.2.3 net8.0 System.Console done').length, 0);
  same(l, 'bare file with line', findLinks('Program.cs:12:3 failed')[0]?.line, 12);
  same(l, 'server url', detectServerUrl('Now listening on: http://localhost:5000'), 'http://localhost:5000');
  same(l, 'server url wildcard', detectServerUrl('Now listening on: http://0.0.0.0:8080'), 'http://localhost:8080');
  same(l, 'resolve relative', resolveLinkPath('../b/x.cs', 'C:/p/a'), 'C:/p/b/x.cs');

  /* ---------------------------------------------------------------- NuGet */
  const n = 'nuget';
  const props = '<Project>\r\n  <PropertyGroup>\r\n    <ManagePackageVersionsCentrally>true</ManagePackageVersionsCentrally>\r\n  </PropertyGroup>\r\n  <ItemGroup>\r\n    <PackageVersion Include="Serilog" Version="3.1.1" />\r\n    <!-- keep me -->\r\n    <PackageVersion Include="xunit" Version="2.9.0"/>\r\n  </ItemGroup>\r\n</Project>\r\n';
  const up = setCpmVersion(props, 'serilog', '4.0.0');
  check(n, 'cpm update keeps formatting', up.action === 'updated' && up.text === props.replace('3.1.1', '4.0.0'));
  const add = setCpmVersion(props, 'Dapper', '2.1.35');
  check(n, 'cpm add after last, same indent + EOL', add.action === 'added' && add.text.includes('    <PackageVersion Include="xunit" Version="2.9.0"/>\r\n    <PackageVersion Include="Dapper" Version="2.1.35" />\r\n  </ItemGroup>'));
  same(n, 'cpm read', readCpmVersion(props, 'XUNIT'), '2.9.0');
  const rm = removeCpmVersion(props, 'Serilog');
  check(n, 'cpm remove line', rm.action === 'removed' && !rm.text.includes('Serilog') && rm.text.includes('keep me'));
  check(n, 'cpm unchanged when same', setCpmVersion(props, 'Serilog', '3.1.1').changed === false);
  check(n, 'cpm creates ItemGroup when none', setCpmVersion('<Project>\n</Project>\n', 'A', '1.0.0').text === '<Project>\n  <ItemGroup>\n    <PackageVersion Include="A" Version="1.0.0" />\n  </ItemGroup>\n</Project>\n');
  const cs = '<Project Sdk="Microsoft.NET.Sdk">\n  <ItemGroup>\n    <PackageReference Include="Serilog" />\n  </ItemGroup>\n</Project>\n';
  check(n, 'add PackageReference without version (CPM)', addPackageReference(cs, 'Dapper').text.includes('    <PackageReference Include="Dapper" />\n  </ItemGroup>'));
  check(n, 'remove PackageReference drops empty ItemGroup', removePackageReference(cs, 'Serilog').text === '<Project Sdk="Microsoft.NET.Sdk">\n</Project>\n');
  const od = parseOutdatedJson('Some banner\n{"version":1,"projects":[{"path":"C:\\\\a\\\\A.csproj","frameworks":[{"framework":"net8.0","topLevelPackages":[{"id":"Serilog","requestedVersion":"3.1.1","resolvedVersion":"3.1.1","latestVersion":"4.0.0"}]},{"framework":"net9.0","topLevelPackages":[{"id":"Serilog","requestedVersion":"3.1.1","resolvedVersion":"3.1.1","latestVersion":"4.0.0"}]}]}]}');
  same(n, 'outdated json (de-duplicated per project)', od.map((x) => [x.projectPath, x.id, x.latest]), [['C:/a/A.csproj', 'Serilog', '4.0.0']]);
  same(n, 'nuget.config', parseNugetConfig('<configuration><packageSources><clear /><add key="a" value="https://a/index.json" /><add key="b" value="C:\\feed" /></packageSources><disabledPackageSources><add key="b" value="true" /></disabledPackageSources></configuration>'), { sources: [{ key: 'a', url: 'https://a/index.json', enabled: true }, { key: 'b', url: 'C:\\feed', enabled: false }], cleared: true });
  const trx = parseTrx('<Results><UnitTestResult testName="A.B" outcome="Passed" duration="00:00:00.0120000" /><UnitTestResult testName="A.C &amp; D" outcome="Failed" duration="00:00:01.5"><Output><ErrorInfo><Message>Expected: 5 Actual: 4</Message><StackTrace>at X in C:\\a\\b.cs:line 3</StackTrace></ErrorInfo></Output></UnitTestResult></Results>');
  same('tests', 'TRX parse', [trx.map((t) => [t.name, t.outcome, t.durationMs]), summarize(trx)], [[['A.B', 'Passed', 12], ['A.C & D', 'Failed', 1500]], { passed: 1, failed: 1, skipped: 0, total: 2 }]);
  check('tests', 'TRX failure details', !!trx[1].message?.startsWith('Expected') && !!trx[1].stack?.includes('line 3'));
  return out;
}
