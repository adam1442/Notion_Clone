import type { SettingDefinition } from '@/features/settings/types';

const CAT = ['Tools', 'Decompiler'];
const d = (key: string, type: SettingDefinition['type'], def: unknown, title: string, extra: Partial<SettingDefinition> = {}): SettingDefinition => ({ key, type, default: def, title, category: CAT, scope: 'app', ...extra });

/** `decompile.*` — rendered by Settings ▸ Tools ▸ Decompiler. */
export const DECOMPILE_DEFINITIONS: SettingDefinition[] = [
  d('decompile.ilspyPath', 'path', '', 'ilspycmd executable', { description: 'Leave empty to use <data>/tools/ilspycmd, then PATH, then ~/.dotnet/tools. Install it with Tools ▸ Decompiler ▸ Install ILSpy command-line tool.', group: 'ILSpy', order: 1 }),
  d('decompile.ilspyVersion', 'string', '', 'ilspycmd version to install', { description: 'Empty = latest. Recent ilspycmd releases need a recent .NET SDK to install; pin an older package version here if the install fails with a compatibility error.', group: 'ILSpy', order: 2 }),
  d('decompile.ilspyGuiPath', 'path', '', 'ILSpy (GUI) executable', { description: 'Optional. Enables “Open in ILSpy” for assemblies (ILSpy.exe /navigateTo is not assumed; the assembly is passed as the only argument).', group: 'ILSpy', order: 3 }),
  d('decompile.languageVersion', 'enum', 'Latest', 'C# language version of the output', { enum: ['Latest', 'Preview', 'CSharp12_0', 'CSharp11_0', 'CSharp10_0', 'CSharp9_0', 'CSharp8_0', 'CSharp7_3'], description: 'Passed as --languageversion. Older ilspycmd versions may reject newer names; the flag is verified with --help at runtime.', group: 'ILSpy', order: 4 }),
  d('decompile.serverFirst', 'boolean', true, 'Prefer the language server’s metadata source', { description: 'Go to Definition into library code uses the server’s decompiled/metadata document (csharp-ls csharp:/ URIs, Roslyn metadata-as-source) when it returns one.', group: 'Go to Definition', order: 5 }),
  d('decompile.ilspyFallback', 'boolean', true, 'Fall back to ILSpy when the server finds no source', { description: 'When Go to Definition returns nothing for a library symbol, resolve the owning assembly (dotnet msbuild ReferencePath / project.assets.json) and decompile the type with ilspycmd.', group: 'Go to Definition', order: 6 }),
  d('decompile.preferRuntimeAssemblies', 'boolean', true, 'Decompile implementation assemblies instead of reference assemblies', { description: 'Reference-pack DLLs only contain signatures (bodies are “throw null”). The installed shared runtime (Microsoft.NETCore.App / WindowsDesktop.App) is used when a matching file exists.', group: 'Go to Definition', order: 7 }),
  d('decompile.timeoutSec', 'number', 90, 'Timeout per ilspycmd run', { min: 10, max: 900, step: 10, unit: 's', group: 'Limits', order: 8 }),
  d('decompile.cacheMaxMb', 'number', 200, 'Decompiled-source cache size limit', { min: 10, max: 4096, step: 10, unit: 'MB', description: 'Least recently used files are deleted when the cache grows beyond this size. Location: <data>/cache/decompiled.', group: 'Limits', order: 9 }),
  d('decompile.confirmAssemblyMb', 'number', 8, 'Confirm before decompiling assemblies larger than', { min: 1, max: 512, step: 1, unit: 'MB', description: 'Whole-assembly export and type listing of very large assemblies can take a long time and a lot of memory.', group: 'Limits', order: 10 }),
  d('decompile.maxCandidates', 'number', 6, 'Assemblies tried per symbol', { min: 1, max: 20, step: 1, description: 'How many candidate assemblies the ILSpy fallback tries (one process each) before giving up.', group: 'Limits', order: 11 }),
];
