import { create } from 'zustand';
import { platform } from '@/app/services';
import { createLogger } from '@/core/log';
import { dirname, join } from '@/platform/path';
import { readText } from '@/platform/fsUtils';
import { dotnetCommands, splitArgs, type BuildFlags, type DotnetCommand } from './commands';
import { highestSdk, parseGlobalJson, parseInfo, parseRuntimes, parseSdks, resolveSdk, supportedTfms, type DotnetInfoText, type RuntimeInfo, type SdkInfo, type SdkResolution } from './dotnetInfo';
import { getSetting, parseEnvLines } from './toolSettings';
import { startTask, type TaskHandle, type TaskKind, type TaskOptions } from './taskRunner';
import { BUILTIN_TEMPLATES, mergeTemplates, parseDotnetNewList, type DotnetTemplate } from './templateCatalog';

const log = createLogger('dotnet');

export interface DotnetInfo {
  available: boolean;
  dotnetPath: string;
  sdks: SdkInfo[];
  runtimes: RuntimeInfo[];
  highestSdk?: SdkInfo;
  text: DotnetInfoText;
  /** Derived from the installed SDK majors (never hardcoded). */
  tfms: string[];
  loadedAt: number;
}

const EMPTY: DotnetInfo = { available: false, dotnetPath: 'dotnet', sdks: [], runtimes: [], text: {}, tfms: [], loadedAt: 0 };

/** Reactive snapshot for UI (run-config dialog, Services window). */
export const useDotnetInfo = create<{ info: DotnetInfo; loading: boolean }>(() => ({ info: EMPTY, loading: false }));

let inflight: Promise<DotnetInfo> | null = null;
let templatesCache: Promise<DotnetTemplate[]> | null = null;

export interface ExecOptions {
  cwd?: string;
  label?: string;
  kind?: TaskKind;
  maxLines?: number;
  token?: TaskOptions['token'];
  onLine?: TaskOptions['onLine'];
  env?: Record<string, string>;
}

export const DotnetService = {
  /** Build flags derived from the `build.*` settings. */
  flags(): BuildFlags {
    return {
      verbosity: getSetting<string>('build.verbosity') as BuildFlags['verbosity'],
      lowMemory: getSetting<boolean>('build.lowMemoryMode'),
      maxCpu: getSetting<number>('build.maxCpuCount'),
      extra: splitArgs(getSetting<string>('build.extraArgs')),
    };
  },

  async dotnetPath(): Promise<string> {
    const override = getSetting<string>('dotnet.path').trim();
    if (override) return override;
    try {
      return (await platform().process.which('dotnet')) ?? 'dotnet';
    } catch {
      return 'dotnet';
    }
  },

  /** SDK/runtime discovery (cached; `force` re-reads). Never throws. */
  info(force = false): Promise<DotnetInfo> {
    if (!force && inflight) return inflight;
    useDotnetInfo.setState({ loading: true });
    inflight = (async (): Promise<DotnetInfo> => {
      const dotnetPath = await DotnetService.dotnetPath();
      const run = async (c: DotnetCommand): Promise<string> => {
        try {
          const r = await platform().process.run({ command: dotnetPath, args: c.args, env: c.env, timeoutMs: 20000 });
          return r.code === 0 || r.stdout ? r.stdout : '';
        } catch (err) {
          log.warn(`dotnet ${c.args.join(' ')} failed`, err);
          return '';
        }
      };
      const [sdkText, rtText, infoText] = await Promise.all([run(dotnetCommands.listSdks()), run(dotnetCommands.listRuntimes()), run(dotnetCommands.info())]);
      const sdks = parseSdks(sdkText);
      const info: DotnetInfo = { available: sdks.length > 0, dotnetPath, sdks, runtimes: parseRuntimes(rtText), highestSdk: highestSdk(sdks), text: parseInfo(infoText), tfms: supportedTfms(sdks), loadedAt: Date.now() };
      useDotnetInfo.setState({ info, loading: false });
      return info;
    })();
    return inflight;
  },

  /** TFMs offered in UI (derived from installed SDKs). */
  async supportedTfms(): Promise<string[]> {
    return (await DotnetService.info()).tfms;
  },

  /** Walks up from `dir` looking for global.json; reports which SDK would be used (and warns if it is missing). */
  async resolveSdkFor(dir: string): Promise<SdkResolution> {
    const info = await DotnetService.info();
    const fs = platform().fs;
    let d = dir;
    for (let i = 0; i < 64; i++) {
      const p = join(d, 'global.json');
      if (await fs.stat(p)) {
        const gj = parseGlobalJson(await readText(fs, p).catch(() => ''));
        if (gj) return resolveSdk(info.sdks, gj, p);
        return { ...resolveSdk(info.sdks, null), warning: `Could not parse ${p}.` };
      }
      const up = dirname(d);
      if (up === d) break;
      d = up;
    }
    return resolveSdk(info.sdks, null);
  },

  /** Starts a dotnet command through the TaskRunner (bounded ring buffer, cancellable, tree-kill). */
  async exec(cmd: DotnetCommand, o: ExecOptions = {}): Promise<TaskHandle> {
    const command = await DotnetService.dotnetPath();
    const env = { ...cmd.env, ...parseEnvLines(getSetting<string>('dotnet.env')), ...(o.env ?? {}) };
    return startTask({ command, args: cmd.args, cwd: o.cwd, env, label: o.label ?? `dotnet ${cmd.args[0] ?? ''}`, kind: o.kind ?? 'dotnet', maxLines: o.maxLines, token: o.token, onLine: o.onLine });
  },

  /** Run to completion and return stdout lines. */
  async capture(cmd: DotnetCommand, o: ExecOptions = {}): Promise<{ code: number | null; lines: string[] }> {
    const h = await DotnetService.exec(cmd, o);
    const r = await h.done;
    return { code: r.code, lines: h.ring.lines() };
  },

  /** Built-in catalog, enriched from `dotnet new list` when the CLI answers (best effort). */
  templates(): Promise<DotnetTemplate[]> {
    templatesCache ??= (async () => {
      try {
        const { lines } = await DotnetService.capture(dotnetCommands.newList(), { label: 'dotnet new list', maxLines: 2000 });
        return mergeTemplates(BUILTIN_TEMPLATES, parseDotnetNewList(lines.join('\n')));
      } catch {
        return [...BUILTIN_TEMPLATES];
      }
    })();
    return templatesCache;
  },

  reset(): void {
    inflight = null;
    templatesCache = null;
  },
};
