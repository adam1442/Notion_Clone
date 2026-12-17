import type { BuildFlags, DotnetCommand } from '@/features/dotnet/commands';
import { dotnetCommands } from '@/features/dotnet/commands';

/**
 * Command lines for the generation strategies (see docs/XAML_CODEBEHIND.md and DECISIONS D16-1 for the SDK findings):
 *  a   `ResolveReferences;MarkupCompilePass1` as a design-time build — `MarkupCompilePass1DependsOn` is empty in Microsoft.WinFX.targets,
 *      so references (`@(ReferencePath)`) must be resolved first.
 *  a2  `Compile` with SkipCompilerExecution — exactly what Roslyn's BuildHost does (CoreCompile → DesignTimeMarkupCompilation → MarkupCompilePass1).
 *  b   a normal `dotnet build --no-restore` (heavier); the markup passes run before csc, so compile errors don't matter.
 */
const BASE_ENV: Record<string, string> = {
  MSBUILDTERMINALLOGGER: 'off', DOTNET_NOLOGO: '1', DOTNET_CLI_TELEMETRY_OPTOUT: '1', DOTNET_CLI_UI_LANGUAGE: 'en',
  DOTNET_CLI_USE_MSBUILD_SERVER: '0', MSBUILDDISABLENODEREUSE: '1',
};

export interface GenTarget {
  csproj: string;
  configuration: string;
  /** Only for multi-targeting projects. */
  tfm?: string;
}

/** Low-memory flags regardless of the user's build settings: no node reuse / shared compilation, single node. */
export const lowMemoryFlags = (f: BuildFlags): BuildFlags => ({ ...f, lowMemory: true, maxCpu: 1, verbosity: 'minimal' });

function designArgs(t: GenTarget, flags: BuildFlags): string[] {
  return [
    'msbuild', t.csproj, '-nologo', '-tl:off', '-v:minimal', '-nodeReuse:false', `-m:${Math.max(1, Math.floor(flags.maxCpu))}`,
    '-p:UseSharedCompilation=false', `-p:Configuration=${t.configuration}`, ...(t.tfm ? [`-p:TargetFramework=${t.tfm}`] : []),
    '-p:DesignTimeBuild=true', '-p:BuildingProject=false', '-p:BuildProjectReferences=false', '-p:AlwaysCompileMarkupFilesInSeparateDomain=false',
  ];
}

export type StrategyId = 'a' | 'a2' | 'b';
export interface Strategy {
  id: StrategyId;
  label: string;
  command: DotnetCommand;
}

export function strategies(t: GenTarget, f: BuildFlags): Strategy[] {
  const flags = lowMemoryFlags(f);
  return [
    { id: 'a', label: 'design-time markup compile', command: { command: 'dotnet', args: [...designArgs(t, flags), '-t:ResolveReferences;MarkupCompilePass1'], env: BASE_ENV } },
    { id: 'a2', label: 'design-time Compile (no csc)', command: { command: 'dotnet', args: [...designArgs(t, flags), '-t:Compile', '-p:SkipCompilerExecution=true', '-p:ProvideCommandLineArgs=true'], env: BASE_ENV } },
    { id: 'b', label: 'project build', command: dotnetCommands.build(t.csproj, flags, { configuration: t.configuration, framework: t.tfm, noRestore: true }) },
  ];
}

export const restoreCommand = (csproj: string, f: BuildFlags): DotnetCommand => dotnetCommands.restore(csproj, lowMemoryFlags(f));
