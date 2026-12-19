import { create } from 'zustand';
import { platform } from '@/app/services';
import { isPageVisible } from '@/core/async';
import { getSetting } from '@/features/settings/api';
import { isPowerSave } from '../resources/powerSave';
import type { ProcessStat } from '@/platform/types';
import { SeriesRing } from './ring';

export const SERIES = ['CPU %', 'Working set MB', 'Private MB', 'Threads'] as const;
const MB = 1048576;

export type SamplerStatus = 'idle' | 'sampling' | 'paused' | 'ended' | 'unavailable';
export interface PerfState {
  status: SamplerStatus;
  pid?: number;
  key?: string;
  version: number;
  procs: ProcessStat[];
  cpuCount: number;
  message?: string;
  intervalMs: number;
}
export const usePerf = create<PerfState>(() => ({ status: 'idle', version: 0, procs: [], cpuCount: 1, intervalMs: 2000 }));

let ring = new SeriesRing(150, SERIES.length);
let timer: ReturnType<typeof setTimeout> | undefined;
let gen = 0;
let warm = false;
export const getRing = (): SeriesRing => ring;

const interval = (): number => Math.max(1000, getSetting<number>('performance.intervalMs') || 2000, isPowerSave() ? 3000 : 0);

function reset(intervalMs: number): void {
  const windowMs = Math.max(1, getSetting<number>('performance.windowMinutes') || 5) * 60_000;
  ring = new SeriesRing(Math.ceil(windowMs / intervalMs) + 2, SERIES.length);
}

const set = (p: Partial<PerfState>): void => usePerf.setState((s) => ({ ...s, ...p, version: s.version + 1 }));

/** Starts (or restarts) sampling `pid`. The history is cleared when the target changes. Call only while the window is visible. */
export function startSampling(pid: number, key: string): void {
  const cur = usePerf.getState();
  if (cur.pid === pid && cur.key === key && (cur.status === 'sampling' || cur.status === 'paused')) return;
  stopTimer();
  const ms = interval();
  const resume = cur.pid === pid && cur.key === key && cur.status === 'idle' && ring.length > 0 && ring.capacity === Math.ceil(Math.max(1, getSetting<number>('performance.windowMinutes') || 5) * 60_000 / ms) + 2;
  if (!resume) reset(ms);
  warm = false;
  set({ status: 'sampling', pid, key, procs: [], message: undefined, intervalMs: ms });
  schedule(0);
}

function stopTimer(): void { gen++; if (timer) clearTimeout(timer); timer = undefined; }

/** Stops the timer (window hidden). The collected history is kept so reopening the window shows it. */
export function pauseForHidden(): void {
  stopTimer();
  const s = usePerf.getState();
  if (s.status === 'sampling') usePerf.setState({ status: 'idle' });
}

export function setPaused(paused: boolean): void {
  const s = usePerf.getState();
  if (paused && s.status === 'sampling') { stopTimer(); set({ status: 'paused' }); }
  else if (!paused && s.status === 'paused' && s.pid) { set({ status: 'sampling' }); warm = false; schedule(0); }
}

export function clearHistory(): void { ring.clear(); set({}); }
export function markEnded(message = 'The process has exited.'): void { stopTimer(); set({ status: 'ended', message }); }
export const csv = (): string => ring.toCsv(SERIES);

function schedule(delay: number): void {
  const my = ++gen;
  timer = setTimeout(() => { void tick(my); }, delay);
}

async function tick(my: number): Promise<void> {
  if (my !== gen) return;
  const { pid } = usePerf.getState();
  if (!pid) return;
  if (!isPageVisible()) return schedule(interval()); // window minimised: keep the timer cheap, take no sample
  const sys = platform().system;
  try {
    if (sys.processStats) {
      const r = await sys.processStats([pid]);
      if (my !== gen) return;
      if (r.procs.length === 0) return markEnded();
      const scale = getSetting<string>('performance.cpuScale') === 'core' ? 1 : Math.max(1, r.cpuCount);
      const sum = (f: (p: ProcessStat) => number): number => r.procs.reduce((a, p) => a + f(p), 0);
      const threads = r.procs.every((p) => typeof p.threads === 'number') ? sum((p) => p.threads as number) : NaN;
      if (warm) ring.push(Date.now(), [sum((p) => p.cpu) / scale, sum((p) => p.workingSet) / MB, sum((p) => p.privateBytes) / MB, threads]);
      warm = true; // the first sample has no CPU delta yet
      set({ procs: r.procs, cpuCount: r.cpuCount });
    } else {
      const m = await sys.memory();
      if (my !== gen) return;
      const bytes = m.childBytes[String(pid)];
      if (bytes === undefined) return markEnded();
      ring.push(Date.now(), [NaN, bytes / MB, NaN, NaN]);
      set({ procs: [], message: 'This host reports memory only (CPU / threads need system_process_stats).' });
    }
  } catch (e) {
    return void (stopTimer(), set({ status: 'unavailable', message: e instanceof Error ? e.message : String(e) }));
  }
  schedule(warm && ring.length === 0 ? 700 : interval());
}
