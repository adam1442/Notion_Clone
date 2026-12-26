import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Button } from '@/ui/Button';
import { useDebounced, CpuContext, type CpuCtx } from '../../cpu/useCpu';
import { useCpuStore } from '../../cpu/cpuStore';
import { CpuQueries } from '../../host/cpuQueries';
import { profilerHost } from '../../host/client';
import { describeError, type FriendlyError } from '../../model/errors';
import { getPaths } from '../../session/paths';
import { useRecording } from '../../store/recordingStore';
import { useSessions } from '../../store/sessionsStore';
import { useProfilerUi, useTimeRange } from '../../store/uiStore';
import { CPU } from '../../strings.cpu';
import { Delayed, EmptyState, InlineAlert, Skeleton } from '../../ui/kit/kit';
import { useMode } from '../useMode';

/**
 * Creates the `CpuQueries` of the open recording and keeps its filter in step with the shared state: the master timeline brush
 * (debounced 150 ms), thread, sample kind, idle threads and "collapse framework frames". Every change cancels what is in flight
 * and bumps `rev`, which makes the views refetch. Children only mount once a session is open.
 */
export function CpuProvider({ children }: { children: ReactNode }) {
  const session = useSessions((s) => s.selected);
  const setView = useProfilerUi((s) => s.setView);
  const range = useDebounced(useTimeRange((s) => s.range), 150);
  const samples = useCpuStore((s) => s.samples);
  const includeIdle = useCpuStore((s) => s.includeIdle);
  const threads = useCpuStore((s) => s.threads);
  const collapseExternal = useCpuStore((s) => s.collapseExternal);
  const myCodeChoice = useCpuStore((s) => s.myCode);
  const mode = useMode();
  const [queries, setQueries] = useState<CpuQueries | null>(null);
  const [error, setError] = useState<FriendlyError | null>(null);
  const counter = useRef(0);
  const sessionId = session?.sessionId ?? null;

  useEffect(() => {
    setQueries(null);
    setError(null);
    if (!sessionId) return;
    let dead = false;
    let made: CpuQueries | null = null;
    useCpuStore.getState().reset();
    void (async () => {
      try {
        const paths = await getPaths();
        if (dead) return;
        const ctx = useRecording.getState().context;
        made = new CpuQueries(profilerHost, { sessionId, ...paths }, { userModules: ctx?.userModules ?? null, outputDirs: ctx?.outputDirs ?? null });
        setQueries(made);
      } catch (e) {
        if (!dead) setError(describeError(e));
      }
    })();
    return () => { dead = true; made?.cancel(); };
  }, [sessionId]);

  // Applying the filter during render (idempotent) guarantees children never fetch with a stale filter.
  const rev = useMemo(() => {
    queries?.setFilter({ range, threads, samples, includeIdle, collapseExternal });
    return ++counter.current;
  }, [queries, range, threads, samples, includeIdle, collapseExternal]);

  const value = useMemo<CpuCtx | null>(() => (queries && session ? { queries, session, rev, myCode: myCodeChoice ?? mode === 'simple' } : null), [queries, session, rev, myCodeChoice, mode]);

  if (!session) {
    return <div className="kp-scroll"><EmptyState icon="cpu" title={CPU.noSession.title} text={CPU.noSession.text} action={<Button onClick={() => setView('sessions')}>{CPU.noSession.action}</Button>} /></div>;
  }
  if (error) return <div className="kp-scroll"><InlineAlert tone="bad" title={error.message}>{error.hint}</InlineAlert></div>;
  if (!value) return <div className="kp-scroll"><Delayed><Skeleton rows={6} height={18} /></Delayed></div>;
  return <CpuContext.Provider value={value}>{children}</CpuContext.Provider>;
}
