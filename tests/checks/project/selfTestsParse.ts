/** Self-checks for the parsers (needs DOMParser: browser, or a polyfill in Node). */
import { loadProjectModel, type ProjectReader } from '@/features/project/projectLoader';
import { applySolutionFilter, parseSln, parseSlnf, parseSlnx } from '@/features/project/parse/sln';
import { check, type TestResult } from './selfTests';

const BOM = '\uFEFF';
const SLN = `${BOM}\r\nMicrosoft Visual Studio Solution File, Format Version 12.00\r\nProject("{2150E333-8FDC-42A3-9474-1A3956D46DE8}") = "src", "src", "{AAAAAAAA-0000-0000-0000-000000000001}"\r\nEndProject\r\nProject("{2150E333-8FDC-42A3-9474-1A3956D46DE8}") = "Solution Items", "Solution Items", "{AAAAAAAA-0000-0000-0000-000000000002}"\r\n\tProjectSection(SolutionItems) = preProject\r\n\t\t.editorconfig = .editorconfig\r\n\tEndProjectSection\r\nEndProject\r\nProject("{FAE04EC0-301F-11D3-BF4B-00C04F79EFBC}")   =   "برنامه"  ,  "src\\برنامه\\برنامه.csproj" ,  "{BBBBBBBB-0000-0000-0000-000000000001}"\r\nEndProject\r\nProject("{9A19103F-16F7-4668-BE54-9A1E7A4F7556}") = "Lib", "src\\Lib\\Lib.csproj", "{BBBBBBBB-0000-0000-0000-000000000002}"\r\nEndProject\r\nGlobal\r\n\tGlobalSection(SolutionConfigurationPlatforms) = preSolution\r\n\t\tDebug|Any CPU = Debug|Any CPU\r\n\t\tRelease|Any CPU = Release|Any CPU\r\n\tEndGlobalSection\r\n\tGlobalSection(NestedProjects) = preSolution\r\n\t\t{BBBBBBBB-0000-0000-0000-000000000001} = {AAAAAAAA-0000-0000-0000-000000000001}\r\n\t\t{BBBBBBBB-0000-0000-0000-000000000002} = {AAAAAAAA-0000-0000-0000-000000000001}\r\n\tEndGlobalSection\r\nEndGlobal\r\n`;
const SLNX = `<Solution>\n  <Configurations><BuildType Name="Debug" /><BuildType Name="Release" /></Configurations>\n  <Folder Name="/Solution Items/"><File Path=".editorconfig" /></Folder>\n  <Folder Name="/src/libs/"><Project Path="src/Lib/Lib.csproj" /></Folder>\n  <Project Path="src/App/App.csproj" />\n</Solution>`;

function mem(files: Record<string, string>): ProjectReader {
  return { readText: async (p) => files[p] ?? null };
}

export async function runParserTests(): Promise<TestResult[]> {
  const t: TestResult[] = [];
  const sln = parseSln(SLN, 'C:/S/My.sln');
  check(t, 'sln: BOM/CRLF/odd spacing, projects', sln.projects.map((p) => [p.name, p.path]), [['برنامه', 'C:/S/src/برنامه/برنامه.csproj'], ['Lib', 'C:/S/src/Lib/Lib.csproj']]);
  check(t, 'sln: folders + items', sln.folders.map((f) => [f.name, f.files.length]), [['src', 0], ['Solution Items', 1]]);
  check(t, 'sln: nested projects', sln.projects.map((p) => p.folderId), ['AAAAAAAA-0000-0000-0000-000000000001', 'AAAAAAAA-0000-0000-0000-000000000001']);
  check(t, 'sln: configurations', sln.configurations, ['Debug|Any CPU', 'Release|Any CPU']);
  const slnx = parseSlnx(SLNX, 'C:/S/My.slnx');
  check(t, 'slnx: projects + folders', [slnx.projects.map((p) => [p.name, p.folderId]), slnx.folders.map((f) => f.id)], [[['Lib', '/src/libs/'], ['App', undefined]], ['/Solution Items/', '/src/', '/src/libs/']]);
  check(t, 'slnx: nested folder parent', slnx.folders.find((f) => f.id === '/src/libs/')?.parentId, '/src/');
  check(t, 'slnx: configurations', slnx.configurations, ['Debug', 'Release']);
  const f = parseSlnf('{"solution":{"path":"My.sln","projects":["src\\\\Lib\\\\Lib.csproj"]}}', 'C:/S/My.slnf');
  const filtered = applySolutionFilter(sln, f, 'C:/S/My.slnf');
  check(t, 'slnf: only listed projects, folders pruned', [filtered.format, filtered.projects.map((p) => p.name), filtered.folders.map((x) => x.name)], ['slnf', ['Lib'], ['src']]);

  const files: Record<string, string> = {
    'C:/R/Directory.Build.props': '<Project><PropertyGroup><Nullable>enable</Nullable><LangVersion>12</LangVersion></PropertyGroup></Project>',
    'C:/R/Directory.Packages.props': '<Project><PropertyGroup><ManagePackageVersionsCentrally>true</ManagePackageVersionsCentrally></PropertyGroup><ItemGroup><PackageVersion Include="Serilog" Version="4.0.0" /><PackageVersion Include="xunit" Version="2.9.0" /></ItemGroup></Project>',
    'C:/R/Web/Web.csproj': '<Project Sdk="Microsoft.NET.Sdk.Web"><PropertyGroup><TargetFrameworks>net11.0;net8.0</TargetFrameworks><ImplicitUsings>enable</ImplicitUsings><RootNamespace>Shop.Web</RootNamespace></PropertyGroup><ItemGroup><PackageReference Include="Serilog" /><PackageReference Include="Dapper" Version="2.1.0" /><PackageReference Include="Pkg"><Version>1.2.3</Version></PackageReference><ProjectReference Include="..\\Core\\Core.csproj" /></ItemGroup></Project>',
    'C:/R/Web/Properties/launchSettings.json': '{ // comment\n "profiles": { "http": { "commandName": "Project", "applicationUrl": "http://localhost:5000" } } }',
    'C:/R/Tests/Tests.csproj': '<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><TargetFramework>net99.1</TargetFramework></PropertyGroup><ItemGroup><PackageReference Include="xunit" /></ItemGroup></Project>',
    'C:/R/Wpf/Wpf.csproj': '<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><OutputType>WinExe</OutputType><TargetFramework>net11.0-windows</TargetFramework><UseWPF>true</UseWPF></PropertyGroup></Project>',
    'C:/R/Old/Old.csproj': `${BOM}<?xml version="1.0" encoding="utf-8"?>\n<Project ToolsVersion="15.0" xmlns="http://schemas.microsoft.com/developer/msbuild/2003">\n  <PropertyGroup Condition=" '$(Configuration)|$(Platform)' == 'Debug|AnyCPU' "><DefineConstants>DEBUG</DefineConstants></PropertyGroup>\n  <PropertyGroup Condition=" '$(Configuration)|$(Platform)' == 'Release|AnyCPU' "><DefineConstants>RELEASE</DefineConstants></PropertyGroup>\n  <PropertyGroup><OutputType>Library</OutputType><AssemblyName>Old.Lib</AssemblyName><TargetFrameworkVersion>v4.8</TargetFrameworkVersion></PropertyGroup>\n  <ItemGroup><Compile Include="A.xaml.cs"><DependentUpon>A.xaml</DependentUpon></Compile><Compile Include="..\\Shared\\S.cs"><Link>S.cs</Link></Compile></ItemGroup>\n</Project>`,
    'C:/R/Broken/Broken.csproj': '<Project><PropertyGroup></Project>',
  };
  const r = mem(files);
  const web = await loadProjectModel('C:/R/Web/Web.csproj', r);
  check(t, 'proj: SDK + multi TFM', [web.style, web.sdk, web.targetFrameworks], ['sdk', 'Microsoft.NET.Sdk.Web', ['net11.0', 'net8.0']]);
  check(t, 'proj: kind web', web.kind, 'web');
  check(t, 'proj: inherited Directory.Build.props', [web.nullable, web.langVersion], [true, '12']);
  check(t, 'proj: CPM + attr + child versions', web.packageRefs, [{ id: 'Serilog', version: '4.0.0', source: 'cpm' }, { id: 'Dapper', version: '2.1.0', source: 'csproj' }, { id: 'Pkg', version: '1.2.3', source: 'csproj' }]);
  check(t, 'proj: ProjectReference resolved', web.projectRefs, ['C:/R/Core/Core.csproj']);
  check(t, 'proj: launch profiles (comments ok)', web.launchProfiles?.map((p) => [p.name, p.applicationUrl]), [['http', 'http://localhost:5000']]);
  check(t, 'proj: root namespace + implicit usings', [web.rootNamespace, web.implicitUsings], ['Shop.Web', true]);
  const tests = await loadProjectModel('C:/R/Tests/Tests.csproj', r);
  check(t, 'proj: future TFM net99.1 + test kind (CPM)', [tests.targetFrameworks, tests.kind, tests.packageRefs[0]?.version], [['net99.1'], 'test', '2.9.0']);
  check(t, 'proj: root namespace falls back to file name', tests.rootNamespace, 'Tests');
  const wpf = await loadProjectModel('C:/R/Wpf/Wpf.csproj', r);
  check(t, 'proj: wpf kind', wpf.kind, 'wpf');
  const old = await loadProjectModel('C:/R/Old/Old.csproj', r);
  check(t, 'legacy: style/TFM/BOM/ns from AssemblyName', [old.style, old.targetFrameworks, old.rootNamespace], ['legacy', ['v4.8'], 'Old.Lib']);
  check(t, 'legacy: Debug conditional group evaluated', old.properties.DefineConstants, 'DEBUG');
  check(t, 'legacy: compile items', old.compileItems, [{ include: 'A.xaml.cs', dependentUpon: 'A.xaml' }, { include: '../Shared/S.cs', link: 'S.cs' }]);
  check(t, 'legacy: DependentUpon map', old.dependentUpon['C:/R/Old/A.xaml.cs'], 'C:/R/Old/A.xaml');
  const broken = await loadProjectModel('C:/R/Broken/Broken.csproj', r);
  check(t, 'proj: unparsable → error shell', [typeof broken.error, broken.name], ['string', 'Broken']);
  const missing = await loadProjectModel('C:/R/Nope/Nope.csproj', r);
  check(t, 'proj: missing file → error shell', missing.error, 'Project file not found');
  return t;
}
