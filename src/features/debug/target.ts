import { platform } from '@/app/services';
import { dirname, join } from '@/platform/path';
import { DotnetService } from '@/features/dotnet/service';
import { splitArgs } from '@/features/dotnet/commands';
import { parseEnvLines } from '@/features/dotnet/toolSettings';
import { modelFor } from '@/features/project/projectStore';
import type { RunConfig } from '@/features/run/configStore';
import { toAdapterPath } from './paths';

export async function resolveLaunch(config: RunConfig): Promise<Record<string, unknown>> {
  const path = config.projectPath;
  const model = path ? modelFor(path) : undefined;
  let framework = config.framework;
  if (!framework && model && model.targetFrameworks.length > 1) throw new Error('Select a target framework in Edit Configurations before debugging a multi-target project.');
  framework ||= model?.targetFrameworks[0];
  let program = config.exePath;
  if (!program && path) {
    const dotnet = await DotnetService.dotnetPath();
    const args = ['msbuild', path, '-getProperty:TargetPath,TargetFramework,OutputType,UseWPF,AssemblyName', '-p:Configuration=Debug', ...(framework ? [`-p:TargetFramework=${framework}`] : [])];
    const result = await platform().process.run({ command: dotnet, args, cwd: dirname(path), timeoutMs: 30000 });
    if (result.code === 0) {
      try { const o = JSON.parse(result.stdout.slice(result.stdout.indexOf('{'))) as { Properties?: { TargetPath?: string } }; program = o.Properties?.TargetPath || undefined; } catch { /* older SDK or output */ }
    }
    if (!program && framework && model?.assemblyName) program = join(dirname(path), 'bin', 'Debug', framework, `${model.assemblyName}.dll`);
  }
  if (!program) throw new Error('Unable to resolve the Debug output. Set a framework and build the project.');
  if (!(await platform().fs.stat(program).catch(() => null))) throw new Error(`Debug target does not exist: ${program}`);
  const profile = model?.launchProfiles?.find((x) => x.name === config.launchProfile);
  const cwd = config.cwd || profile?.workingDirectory || (path ? dirname(path) : dirname(program));
  const env = { ...profile?.environmentVariables, ...parseEnvLines(config.env ?? ''), ...(config.urls ? { ASPNETCORE_URLS: config.urls } : profile?.applicationUrl ? { ASPNETCORE_URLS: profile.applicationUrl } : {}) };
  const userArgs = splitArgs(config.args ?? profile?.commandLineArgs ?? '');
  // netcoredbg executes an executable verbatim; for DLLs launch the configured dotnet host.
  const dll = /\.dll$/i.test(program);
  return { program: dll ? toAdapterPath(await DotnetService.dotnetPath()) : toAdapterPath(program), args: dll ? [toAdapterPath(program), ...userArgs] : userArgs, cwd: toAdapterPath(cwd), env };
}
