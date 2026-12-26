import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Button } from '@/ui/Button';
import { useDebounced } from '../cpu/useCpu';
import { profilerHost } from '../host/client';
import { RuntimeQueries } from '../host/runtimeQueries';
import type { Session } from '../host/protocol';
import { describeError, type FriendlyError } from '../model/errors';
import { getPaths } from '../session/paths';
import { useRecording } from '../store/recordingStore';
import { useSessions } from '../store/sessionsStore';
import { useProfilerUi, useTimeRange } from '../store/uiStore';
import { Delayed, EmptyState, InlineAlert, Skeleton, type KpIconName } from '../ui/kit/kit';

export interface RuntimeCtx { queries: RuntimeQueries; session: Session; rev: number }
export const RuntimeContext = createContext<RuntimeCtx | null>(null);

export function useRuntimeCtx(): RuntimeCtx {
  const c = useContext(RuntimeContext);
  if (!c) throw new Error('Runtime view used outside <RuntimeContext>');
  return c;
}

/**
 * `RuntimeQueries` of the open recording, kept in step with the master timeline brush (debounced 150 ms). Every change cancels
 * what is in flight and bumps `rev`. Children only mount once a recording is open.
 */
export function RuntimeProvider({ children, icon, title, text }: { children: ReactNode; icon: KpIconName; title: string; text: string }) {
  const session = useSessions((s) => s.selected);
  const setView = useProfilerUi((s) => s.setView);
  const range = useDebounced(useTimeRange((s) => s.range), 150);
  const [queries, setQueries] = useState<RuntimeQueries | null>(null);
  const [error, setError] = useState<FriendlyError | null>(null);
  const counter = useRef(0);
  const sessionId = session?.sessionId ?? null;

  useEffect(() => {
    setQueries(null);
    setError(null);
    if (!sessionId) return;
    let dead = false;
    let made: RuntimeQueries | null = null;
    void (async () => {
      try {
        const paths = await getPaths();
        if (dead) return;
        const ctx = useRecording.getState().context;
        made = new RuntimeQueries(profilerHost, { sessionId, ...paths }, { userModules: ctx?.userModules ?? null, outputDirs: ctx?.outputDirs ?? null });
        setQueries(made);
      } catch (e) {
        if (!dead) setError(describeError(e));
      }
    })();
    return () => { dead = true; made?.cancel(); };
  }, [sessionId]);

  const rev = useMemo(() => {
    queries?.setFilter({ range });
    return ++counter.current;
  }, [queries, range]);
  const value = useMemo<RuntimeCtx | null>(() => (queries && session ? { queries, session, rev } : null), [queries, session, rev]);

  if (!session) return <div className="kp-scroll"><EmptyState icon={icon} title={title} text={text} action={<Button onClick={() => setView('sessions')}>Open a recording</Button>} /></div>;
  if (error) return <div className="kp-scroll"><InlineAlert tone="bad" title={error.message}>{error.hint}</InlineAlert></div>;
  if (!value) return <div className="kp-scroll"><Delayed><Skeleton rows={6} height={18} /></Delayed></div>;
  return <RuntimeContext.Provider value={value}>{children}</RuntimeContext.Provider>;
}
