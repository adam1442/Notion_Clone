import { buildWatchPlan } from '@/features/hotreload/plan';
import { classifyWatchLine, stripWatchPrefix, xamlAction } from '@/features/hotreload/patterns';

/** Checks the pattern table and the command builder on sample output (strings from the dotnet docs, unverified on a device). */
export function runHotReloadSelfChecks(): { passed: number; failed: string[] } {
  const failed: string[] = [];
  let passed = 0;
  const eq = (n: string, got: unknown, want: unknown): void => {
    if (JSON.stringify(got) === JSON.stringify(want)) passed++;
    else failed.push(`${n}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
  };
  const st = (line: string): string | undefined => classifyWatchLine(line)?.rule.state;
  eq('building', st('dotnet watch 🔨 Building...'), 'building');
  eq('started', st('dotnet watch 🚀 Started'), 'ready');
  eq('waiting beats restarting', st('dotnet watch ⏳ Waiting for a file to change before restarting dotnet...'), 'waiting');
  eq('applied', st('dotnet watch 🔥 Hot reload of changes succeeded.'), 'ready');
  eq('applied counts', classifyWatchLine('dotnet watch 🔥 Hot reload of changes succeeded.')?.rule.applied, true);
  eq('applied (newer)', classifyWatchLine('dotnet watch 🔥 C# and Razor changes applied in 24ms.')?.rule.applied, true);
  eq('file changed', st('dotnet watch ⌚ File changed: .\\Views\\MainWindow.xaml.'), 'applying');
  eq('file name', classifyWatchLine('dotnet watch ⌚ File changed: .\\Views\\MainWindow.xaml.')?.file, '.\\Views\\MainWindow.xaml');
  eq('rude edit', st('dotnet watch ⌚ Unable to apply hot reload because of a rude edit.'), 'needsRestart');
  eq('prompt', classifyWatchLine('❔ Do you want to restart your app - Yes (y) / No (n) / Always (a) / Never (v)?')?.rule.prompt, true);
  eq('compile error', st('C:\\app\\Foo.cs(12,5): error CS1002: ; expected [C:\\app\\App.csproj]'), 'error');
  eq('exited', st('dotnet watch ⌚ Exited with error code 1'), 'waiting');
  eq('app output is not matched', st('Started processing job 7'), undefined);
  eq('ansi tolerated', st('\u001b[36mdotnet watch\u001b[0m 🚀 Started'), 'ready');
  eq('prefix stripped', stripWatchPrefix('dotnet watch ❌ C:\\a\\B.cs(1,2): error CS0103: x'), 'C:\\a\\B.cs(1,2): error CS0103: x');
  eq('xaml restart when silent', xamlAction('restart', false), 'restart');
  eq('xaml watch handled', xamlAction('restart', true), 'none');
  eq('xaml ignore', xamlAction('ignore', false), 'none');
  eq('xaml offer', xamlAction('rebuildOnDemand', false), 'offer');
  const plan = buildWatchPlan({ projectPath: 'C:/a/A.csproj', noLaunchProfile: true, configuration: 'Debug' }, ['--x'], { restartOnly: false, rudeEdit: 'restart', verbosity: 'normal', lowMemory: false, extraArgs: '' });
  eq('command', plan.args, ['watch', 'run', '--project', 'C:/a/A.csproj', '--no-launch-profile', '--non-interactive', '-c', 'Debug', '--', '--x']);
  const p2 = buildWatchPlan({ projectPath: 'p.csproj', launchProfile: 'Dev' }, [], { restartOnly: true, rudeEdit: 'ask', verbosity: 'verbose', lowMemory: true, extraArgs: '' });
  eq('profile + restart-only', [p2.args.includes('--launch-profile'), p2.args.includes('--no-hot-reload'), p2.args.includes('--non-interactive'), p2.args.includes('--verbose'), p2.args.includes('--disable-build-servers')], [true, true, false, true, true]);
  return { passed, failed };
}
