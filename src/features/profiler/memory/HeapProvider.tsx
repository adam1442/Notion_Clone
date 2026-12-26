import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { profilerHost } from '../host/client';
import { HeapQueries } from '../host/heapQueries';
import { LeakQueries } from '../host/leakQueries';
import type { HeapFilter } from '../host/protocol';
import { describeError, type FriendlyError } from '../model/errors';
import { getPaths } from '../session/paths';
import { useRecording } from '../store/recordingStore';
import { Delayed, InlineAlert, Skeleton } from '../ui/kit/kit';
import { loadSnapshots } from './snapshotService';
import { useMem } from './memStore';

export interface HeapCtx { heap: HeapQueries; leak: LeakQueries; rev: number; filter: HeapFilter; userModules: string[] | null }
export const HeapContext = createContext<HeapCtx | null>(null);

export function useHeapCtx(): HeapCtx {
  const c = useContext(HeapContext);
  if (!c) throw new Error('Memory view used outside <HeapContext>');
  return c;
}

/** Heap queries of this workspace (all snapshots, quick ones and those of sessions). Loads the snapshot list once and keeps it in `useMem`. */
export function HeapProvider({ children }: { children: ReactNode }) {
  const [queries, setQueries] = useState<{ heap: HeapQueries; leak: LeakQueries } | null>(null);
  const [error, setError] = useState<FriendlyError | null>(null);
  const revision = useMem((s) => s.revision);
  const myCode = useMem((s) => s.myCode);
  const namespace = useMem((s) => s.namespace);
  const minCount = useMem((s) => s.minCount);
  const userModules = useRecording((s) => s.context?.userModules ?? null);

  useEffect(() => {
    let dead = false;
    useMem.getState().reset();
    void (async () => {
      try {
        const paths = await getPaths();
        if (dead) return;
        const ref = { sessionsDir: paths.sessionsDir, workspaceKey: paths.workspaceKey };
        const q = { heap: new HeapQueries(profilerHost, ref), leak: new LeakQueries(profilerHost, ref) };
        setQueries(q);
        await loadSnapshots(q.heap);
      } catch (e) {
        if (!dead) setError(describeError(e));
      }
    })();
    return () => { dead = true; useMem.getState().reset(); };
  }, []);

  const value = useMemo<HeapCtx | null>(
    () => (queries ? { ...queries, rev: revision, userModules, filter: { myCodeOnly: myCode, userModules: myCode ? userModules : null, namespacePrefix: namespace.trim() || null, minCount: minCount > 0 ? minCount : undefined } } : null),
    [queries, revision, myCode, namespace, minCount, userModules],
  );
  if (error) return <div className="kp-scroll"><InlineAlert tone="bad" title={error.message}>{error.hint}</InlineAlert></div>;
  if (!value) return <div className="kp-scroll"><Delayed><Skeleton rows={6} height={18} /></Delayed></div>;
  return <HeapContext.Provider value={value}>{children}</HeapContext.Provider>;
}
