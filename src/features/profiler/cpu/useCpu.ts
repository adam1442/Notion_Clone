import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { CpuQueries } from '../host/cpuQueries';
import type { Session } from '../host/protocol';
import { describeError, type FriendlyError } from '../model/errors';
import { isCancelled, Latest } from './asyncUtil';

/** What the CPU views share: one `CpuQueries` per recording, a revision that changes whenever the shared filter changed, and the effective filters. */
export interface CpuCtx {
  queries: CpuQueries;
  session: Session;
  /** Increments when the time range / thread / sample filter changed: every view refetches. */
  rev: number;
  myCode: boolean;
}

export const CpuContext = createContext<CpuCtx | null>(null);

export function useCpuCtx(): CpuCtx {
  const c = useContext(CpuContext);
  if (!c) throw new Error('CPU view used outside <CpuContext>');
  return c;
}

export interface Fetched<T> { data: T | null; error: FriendlyError | null; loading: boolean; reload(): void }

/**
 * Runs `fn` whenever `deps` or the shared filter revision change. Only the newest answer is published (sequence numbers), a
 * cancelled request is silent, and the previous data stays on screen while the new one loads (no flicker, scroll is kept).
 */
export function useFetch<T>(fn: (q: CpuQueries) => Promise<T>, deps: readonly unknown[]): Fetched<T> {
  const { queries, rev } = useCpuCtx();
  const [state, setState] = useState<{ data: T | null; error: FriendlyError | null; loading: boolean }>({ data: null, error: null, loading: true });
  const [attempt, setAttempt] = useState(0);
  const latest = useRef(new Latest());
  const run = useRef(fn);
  run.current = fn;

  useEffect(() => {
    const token = latest.current.begin();
    setState((s) => (s.loading && !s.error ? s : { ...s, loading: true, error: null }));
    run.current(queries).then(
      (data) => { if (latest.current.isCurrent(token)) setState({ data, error: null, loading: false }); },
      (e: unknown) => { if (latest.current.isCurrent(token) && !isCancelled(e)) setState((s) => ({ ...s, error: describeError(e), loading: false })); },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queries, rev, attempt, ...deps]);
  useEffect(() => { const l = latest.current; return () => l.invalidate(); }, []);
  const reload = useCallback(() => setAttempt((a) => a + 1), []);
  return { ...state, reload };
}

/** A value that follows `value` after `ms` of quiet. */
export function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}
