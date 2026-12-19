import { useMemo } from 'react';
import { create } from 'zustand';
import { isActiveStatus, useRuns } from '../run/runService';
import { useDebugPid } from './debugPid';

export interface PerfTarget { key: string; pid: number; label: string; source: 'run' | 'debug' | 'manual' }

/** Manually entered PID (attach to any process). */
export const useManualPid = create<{ pid?: number }>(() => ({}));

/** Targets that can be sampled right now: running Run sessions (pid known), the debuggee, a manual PID. */
export function usePerfTargets(): PerfTarget[] {
  const sessions = useRuns((s) => s.sessions);
  const debugPid = useDebugPid((s) => s.pid);
  const manual = useManualPid((s) => s.pid);
  return useMemo(() => {
    const out: PerfTarget[] = [];
    if (debugPid) out.push({ key: `debug:${debugPid}`, pid: debugPid, label: `Debugged process (PID ${debugPid})`, source: 'debug' });
    for (const s of sessions.slice().reverse()) if (s.pid && s.status === 'running' && isActiveStatus(s.status)) out.push({ key: `run:${s.id}`, pid: s.pid, label: `${s.title} (PID ${s.pid})`, source: 'run' });
    if (manual) out.push({ key: `manual:${manual}`, pid: manual, label: `PID ${manual} (manual)`, source: 'manual' });
    return out;
  }, [sessions, debugPid, manual]);
}
