import { useCallback, useEffect, useRef, useState } from 'react';
import { isCancelled, Latest } from './cpu/asyncUtil';
import { describeError, type FriendlyError } from './model/errors';

export interface Fetched<T> { data: T | null; error: FriendlyError | null; loading: boolean; reload(): void }

/**
 * Generic form of the CPU `useFetch`: runs `fn(queries)` when `queries`, `rev` or `deps` change; only the newest answer is
 * published, a cancelled request is silent, and old data stays visible while the new one loads. One request in flight per hook.
 */
export function useQuery<Q, T>(queries: Q, rev: number, fn: (q: Q) => Promise<T>, deps: readonly unknown[], enabled = true): Fetched<T> {
  const [state, setState] = useState<{ data: T | null; error: FriendlyError | null; loading: boolean }>({ data: null, error: null, loading: enabled });
  const [attempt, setAttempt] = useState(0);
  const latest = useRef(new Latest());
  const run = useRef(fn);
  run.current = fn;

  useEffect(() => {
    if (!enabled) { latest.current.invalidate(); setState({ data: null, error: null, loading: false }); return; }
    const token = latest.current.begin();
    setState((s) => (s.loading && !s.error ? s : { ...s, loading: true, error: null }));
    run.current(queries).then(
      (data) => { if (latest.current.isCurrent(token)) setState({ data, error: null, loading: false }); },
      (e: unknown) => { if (latest.current.isCurrent(token) && !isCancelled(e)) setState((s) => ({ ...s, error: describeError(e), loading: false })); },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queries, rev, attempt, enabled, ...deps]);
  useEffect(() => { const l = latest.current; return () => l.invalidate(); }, []);
  const reload = useCallback(() => setAttempt((a) => a + 1), []);
  return { ...state, reload };
}
