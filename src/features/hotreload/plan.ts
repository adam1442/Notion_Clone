import { getSetting } from '@/features/settings/api';
import { splitArgs } from '../dotnet/commands';
import { WATCH_ENV, WATCH_FLAGS } from './patterns';

export interface WatchConfigLike {
  projectPath?: string;
  configuration?: string;
  framework?: string;
  launchProfile?: string;
  noLaunchProfile?: boolean;
}

export interface WatchPlan {
  args: string[];
  env: Record<string, string>;
}

export interface WatchOptions {
  restartOnly: boolean;
  rudeEdit: 'restart' | 'ask';
  verbosity: 'quiet' | 'normal' | 'verbose';
  lowMemory: boolean;
  extraArgs: string;
}

export function readWatchOptions(): WatchOptions {
  return {
    restartOnly: getSetting<boolean>('hotReload.restartOnly'),
    rudeEdit: getSetting<'restart' | 'ask'>('hotReload.rudeEdit'),
    verbosity: getSetting<'quiet' | 'normal' | 'verbose'>('hotReload.verbosity'),
    lowMemory: getSetting<boolean>('hotReload.lowMemory'),
    extraArgs: getSetting<string>('hotReload.extraArgs'),
  };
}

/** `dotnet watch run --project <proj> [--no-launch-profile | --launch-profile <p>] --non-interactive … -- <args>` (flag strings: patterns.ts). */
export function buildWatchPlan(c: WatchConfigLike, appArgs: string[], o: WatchOptions = readWatchOptions()): WatchPlan {
  const F = WATCH_FLAGS;
  const args: string[] = [...F.command, F.project, c.projectPath ?? ''];
  if (c.launchProfile) args.push(F.launchProfile, c.launchProfile);
  else if (c.noLaunchProfile !== false) args.push(F.noLaunchProfile);
  if (o.rudeEdit === 'restart') args.push(F.nonInteractive);
  if (o.restartOnly) args.push(F.noHotReload);
  if (o.verbosity === 'verbose') args.push(F.verbose);
  else if (o.verbosity === 'quiet') args.push(F.quiet);
  args.push(...splitArgs(o.extraArgs));
  if (c.configuration) args.push(F.configuration, c.configuration);
  if (c.framework) args.push(F.framework, c.framework);
  if (o.lowMemory) args.push(...F.lowMemory);
  if (appArgs.length) args.push(F.appArgsSeparator, ...appArgs);
  return { args, env: { ...WATCH_ENV.language, ...(o.rudeEdit === 'restart' ? WATCH_ENV.autoRestart : {}) } };
}
