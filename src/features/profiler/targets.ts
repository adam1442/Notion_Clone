/**
 * "Which process do we mean?" — shared by the Profiler and the Performance Monitor.
 * Keep this module light: the Performance Monitor imports it, so it must not pull profiler code.
 */
import { useMemo } from 'react';
import { create } from 'zustand';
import type { ProcessStat } from '@/platform/types';
import { useDebugPid } from '../performance/debugPid';
import { isActiveStatus, useRuns } from '../run/runService';

export interface RunTarget { key: string; pid: number; label: string; source: 'run' | 'debug' | 'manual' }

/** Manually entered PID (attach to any process). */
export const useManualPid = create<{ pid?: number }>(() => ({}));

/** Targets that exist right now: running Run sessions (pid known), the debuggee, a manual PID. */
export function useRunTargets(): RunTarget[] {
  const sessions = useRuns((s) => s.sessions);
  const debugPid = useDebugPid((s) => s.pid);
  const manual = useManualPid((s) => s.pid);
  return useMemo(() => {
    const out: RunTarget[] = [];
    if (debugPid) out.push({ key: `debug:${debugPid}`, pid: debugPid, label: `Debugged process (PID ${debugPid})`, source: 'debug' });
    for (const s of sessions.slice().reverse()) if (s.pid && s.status === 'running' && isActiveStatus(s.status)) out.push({ key: `run:${s.id}`, pid: s.pid, label: `${s.title} (PID ${s.pid})`, source: 'run' });
    if (manual) out.push({ key: `manual:${manual}`, pid: manual, label: `PID ${manual} (manual)`, source: 'manual' });
    return out;
  }, [sessions, debugPid, manual]);
}

/** The .NET process of a tree: skip the `dotnet run` host and console helpers; prefer the largest remaining process. */
export function pickAppProcess(procs: ProcessStat[]): ProcessStat | undefined {
  const hasKids = (p: ProcessStat): boolean => procs.some((q) => q.parent === p.pid);
  const ok = procs.filter((p) => !/^(conhost|msbuild|vbcscompiler|dotnet-counters|dotnet-ef)/i.test(p.name) && !(/^dotnet(\.exe)?/i.test(p.name) && hasKids(p)));
  return (ok.length ? ok : procs).slice().sort((a, b) => b.workingSet - a.workingSet)[0];
}
