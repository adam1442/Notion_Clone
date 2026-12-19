import { PROPS_A, type PropDef } from './propsA';
import { PROPS_B } from './propsB';

export type { PropDef, ValueKind } from './propsA';

export const PROPERTY_CATALOG: readonly PropDef[] = [...PROPS_A, ...PROPS_B];

/** Lower-cased name → definition (first definition wins). */
export const PROPERTY_BY_NAME: ReadonlyMap<string, PropDef> = (() => {
  const m = new Map<string, PropDef>();
  for (const d of PROPERTY_CATALOG) if (!m.has(d.name.toLowerCase())) m.set(d.name.toLowerCase(), d);
  return m;
})();

/** Documentation shown on hover for MSBuild reserved / well-known properties that are not settable. */
export const RESERVED_DOCS: Readonly<Record<string, string>> = {
  msbuildprojectdirectory: 'Absolute directory of the project file (no trailing slash).',
  msbuildprojectname: 'Project file name without extension.',
  msbuildprojectfile: 'Project file name with extension.',
  msbuildprojectfullpath: 'Absolute path of the project file.',
  msbuildthisfiledirectory: 'Directory of the file containing this reference (with trailing slash).',
  msbuildthisfile: 'Name of the file containing this reference.',
  msbuildthisfilefullpath: 'Absolute path of the file containing this reference.',
  msbuildstartupdirectory: 'Directory from which MSBuild was started.',
  msbuildbinpath: 'Directory of the running MSBuild binaries.',
  msbuildextensionspath: 'MSBuild extensions folder.',
  msbuildruntimetype: 'Core (dotnet build) or Full (MSBuild.exe).',
  msbuildsdkspath: 'Folder of the bundled .NET SDKs.',
  configuration: 'Active build configuration (Debug/Release).',
  platform: 'Active build platform (AnyCPU, x64…).',
  targetframework: 'Current target framework (inner build when multi-targeting).',
  targetdir: 'Output directory of the build (with trailing slash).',
  targetpath: 'Full path of the primary output.',
  targetname: 'File name of the primary output without extension.',
  targetext: 'Extension of the primary output.',
  outdir: 'Output directory (alias of OutputPath).',
  intermediateoutputpath: 'obj directory of the current build.',
  solutiondir: 'Solution directory (only defined by IDE/solution builds).',
  home: 'User profile directory.',
  os: 'Operating system name (Windows_NT, Unix).',
  nugetpackageroot: 'Global NuGet packages folder.',
  dotnethostpath: 'Path of the dotnet executable.',
  netcoretargetingpackroot: 'Folder of targeting packs.',
};
