import { platform } from '@/app/services';
import { LineSplitter, FallbackDecoder, startTask, type TaskHandle } from '@/features/dotnet/taskRunner';
import { DotnetService } from '@/features/dotnet/service';
import { getSetting } from '@/features/settings/api';
import { join } from '@/platform/path';
import { create } from 'zustand';
import { METRICS, parseCounterLine, type MetricKey } from './counterParse';
import { SeriesRing } from './ring';

export type CountersMode = 'monitor-json' | 'collect' | 'monitor-table';
export interface CountersTool { available: boolean; path?: string; version?: string; mode?: CountersMode; message?: string }
export interface CountersState { tool?: CountersTool; running: boolean; pid?: number; message?: string; latest: Partial<Record<MetricKey, number>>; totals: Partial<Record<MetricKey, number>>; version: number }
export const useCounters = create<CountersState>(() => ({ running: false, latest: {}, totals: {}, version: 0 }));

export const COUNTER_SERIES = METRICS.map((m) => m.key);
let ring = new SeriesRing(150, COUNTER_SERIES.length);
export const getCounterRing = (): SeriesRing => ring;

const exeName = (os: string): string => (os === 'windows' ? 'dotnet-counters.exe' : 'dotnet-counters');
const toolDir = async (): Promise<string> => join((await platform().system.info()).appDataDir, 'tools', 'dotnet-counters');
const run = async (command: string, args: string[]): Promise<{ code: number | null; text: string }> => {
  try { const r = await platform().process.run({ command, args, timeoutMs: 20000, env: { DOTNET_CLI_UI_LANGUAGE: 'en', DOTNET_NOLOGO: '1' } }); return { code: r.code, text: `${r.stdout}\n${r.stderr}` }; } catch (e) { return { code: null, text: e instanceof Error ? e.message : String(e) }; }
};

/** Finds dotnet-counters (setting → portable folder → PATH → ~/.dotnet/tools) and probes which output mode the installed version supports. */
export async function detectCounters(): Promise<CountersTool> {
  const info = await platform().system.info();
  const candidates = [getSetting<string>('performance.counters.path').trim(), join(await toolDir(), exeName(info.os)), (await platform().process.which('dotnet-counters').catch(() => null)) ?? '', join(info.homeDir, '.dotnet', 'tools', exeName(info.os))].filter(Boolean);
  for (const c of candidates) {
    if (c !== 'dotnet-counters' && !(await platform().fs.stat(c).catch(() => null))) continue;
    const v = await run(c, ['--version']);
    const version = /\d+\.\d+\.\d+(?:[.\-+][0-9A-Za-z.]+)?/.exec(v.text)?.[0];
    if (v.code !== 0 || !version) continue;
    const mon = await run(c, ['monitor', '--help']);
    if (/--format\b/.test(mon.text)) return { available: true, path: c, version, mode: 'monitor-json' };
    const col = await run(c, ['collect', '--help']);
    return { available: true, path: c, version, mode: /--format\b/.test(col.text) ? 'collect' : 'monitor-table' };
  }
  return { available: false, message: 'dotnet-counters was not found.' };
}

export async function refreshCountersTool(): Promise<CountersTool> {
  const tool = await detectCounters();
  useCounters.setState({ tool });
  return tool;
}

export async function installCounters(onLine: (l: string) => void): Promise<boolean> {
  const dir = await toolDir();
  await platform().fs.mkdir(dir, true);
  const version = getSetting<string>('performance.counters.version').trim();
  const dotnet = await DotnetService.dotnetPath();
  const args = ['tool', 'install', 'dotnet-counters', '--tool-path', dir, ...(version ? ['--version', version] : [])];
  onLine(`> dotnet ${args.join(' ')}`);
  let code = (await startTask({ command: dotnet, args, label: 'Install dotnet-counters', kind: 'dotnet', maxLines: 500, onLine }).done).code;
  if (code !== 0) { args[1] = 'update'; code = (await startTask({ command: dotnet, args, label: 'Update dotnet-counters', kind: 'dotnet', maxLines: 500, onLine }).done).code; }
  await refreshCountersTool();
  return code === 0;
}

let task: TaskHandle | null = null;
let flush: ReturnType<typeof setInterval> | undefined;
let tail: ReturnType<typeof setInterval> | undefined;
let rotation = 0;

function accept(line: string): void {
  const r = parseCounterLine(line);
  if (!r) return;
  useCounters.setState((s) => {
    const kind = METRICS.find((m) => m.key === r.key)?.kind;
    return { latest: { ...s.latest, [r.key]: r.value }, totals: kind === 'rate' ? { ...s.totals, [r.key]: (s.totals[r.key] ?? 0) + r.value } : s.totals };
  });
}

/** Streams System.Runtime counters of `pid`. Bounded: task ring 300 lines, 5-min series ring, collect files rotated at 2 MB. */
export async function startCounters(pid: number): Promise<void> {
  await stopCounters();
  const tool = useCounters.getState().tool?.available ? (useCounters.getState().tool as CountersTool) : await refreshCountersTool();
  if (!tool.available || !tool.path) { useCounters.setState({ message: tool.message ?? 'dotnet-counters is not installed.' }); return; }
  const every = Math.max(1, getSetting<number>('performance.counters.intervalSec') || 2);
  const windowMs = Math.max(1, getSetting<number>('performance.windowMinutes') || 5) * 60_000;
  ring = new SeriesRing(Math.ceil(windowMs / (every * 1000)) + 2, COUNTER_SERIES.length);
  useCounters.setState({ running: true, pid, message: undefined, latest: {}, totals: {} });
  const base = ['--process-id', String(pid), '--refresh-interval', String(every), '--counters', 'System.Runtime'];
  const lastLines: string[] = [];
  const onLine = (l: string): void => { if (lastLines.push(l) > 6) lastLines.shift(); if (tool.mode !== 'collect') accept(l); };
  const launch = async (): Promise<string | undefined> => {
    let file: string | undefined;
    if (tool.mode === 'collect') {
      const dir = join((await platform().system.info()).appDataDir, 'cache', 'perf');
      await platform().fs.mkdir(dir, true);
      file = join(dir, `counters-${pid}-${rotation++}.json`);
    }
    const args = tool.mode === 'monitor-json' ? ['monitor', ...base, '--format', 'json'] : tool.mode === 'collect' ? ['collect', ...base, '--format', 'json', '-o', file as string] : ['monitor', ...base];
    task = startTask({ command: tool.path as string, args, label: 'dotnet-counters', kind: 'other', maxLines: 300, onLine, env: { DOTNET_CLI_UI_LANGUAGE: 'en', DOTNET_NOLOGO: '1' } });
    void task.done.then((r) => {
      if (!useCounters.getState().running) return;
      const why = lastLines.filter((x) => x.trim()).slice(-2).join(' ').slice(0, 220);
      useCounters.setState({ running: false, message: r.code === 0 ? 'Counters stopped.' : `dotnet-counters exited (${r.code ?? 'n/a'}). ${why || 'The process may not be a .NET process, or runs as another user.'}` });
      clearTimers();
    });
    return file;
  };
  let file = await launch();
  if (file) {
    let offset = 0;
    const dec = new FallbackDecoder();
    const split = new LineSplitter();
    tail = setInterval(() => {
      const f = file;
      if (!f) return;
      void platform().fs.readBytes(f).then(async (bytes) => {
        if (bytes.length > offset) { split.push(dec.decode(bytes.subarray(offset)), accept); offset = bytes.length; }
        if (bytes.length > 2 * 1048576) { // rotate: restart the collector with a fresh file and drop the old one
          await task?.cancel();
          void platform().fs.remove(f).catch(() => undefined);
          offset = 0;
          file = await launch();
        }
      }).catch(() => undefined);
    }, every * 1000);
  }
  flush = setInterval(() => {
    const l = useCounters.getState().latest;
    ring.push(Date.now(), COUNTER_SERIES.map((k) => l[k] ?? NaN));
    useCounters.setState((s) => ({ version: s.version + 1 }));
  }, every * 1000);
}

function clearTimers(): void { if (flush) clearInterval(flush); if (tail) clearInterval(tail); flush = undefined; tail = undefined; }

export async function stopCounters(): Promise<void> {
  clearTimers();
  const t = task;
  task = null;
  if (useCounters.getState().running) useCounters.setState({ running: false });
  await t?.cancel();
}
