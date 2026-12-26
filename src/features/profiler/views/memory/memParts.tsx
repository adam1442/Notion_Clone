import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '@/ui/Button';
import { isCancelled, PagedRows } from '../../cpu/asyncUtil';
import { describeError, type FriendlyError } from '../../model/errors';
import { GEN_NAMES } from '../../memory/memLogic';
import { InlineAlert } from '../../ui/kit/kit';
import '../pages.css';

export const GEN_COLORS = ['--prof-alloc', '--prof-cpu', '--prof-gc', '--prof-exc', '--prof-lock'] as const;

/** Share of each generation as one thin stacked bar. The text version is the accessible name. */
export function GenBar({ mix, text }: { mix: readonly number[]; text: string }) {
  return (
    <span className="kp-genbar" role="img" aria-label={text || 'No objects'} title={text}>
      {mix.map((f, i) => (f > 0 ? <span key={GEN_NAMES[i]} style={{ width: `${f * 100}%`, background: `var(${GEN_COLORS[i]})` }} /> : null))}
    </span>
  );
}

export function GenLegend() {
  return <span className="kp-genlegend" aria-hidden="true">{GEN_NAMES.map((g, i) => <span key={g}><i style={{ background: `var(${GEN_COLORS[i]})` }} />{g}</span>)}</span>;
}

export function ErrorBlock({ error, reload }: { error: FriendlyError; reload?: () => void }) {
  return <InlineAlert tone="bad" title={error.message} live actions={reload ? <Button size="sm" onClick={reload}>Try again</Button> : undefined}>{error.hint}</InlineAlert>;
}

export interface PageResult<T, X = undefined> { total: number; rows: readonly T[]; extra?: X }
export interface Paged<T, X> { total: number; version: number; loading: boolean; error: FriendlyError | null; extra: X | undefined; get(i: number): T | undefined; ensure(i: number): void; reload(): void }

/**
 * A host-paged list: page 0 is fetched when `deps` change, other pages when a row near the viewport asks for them (`ensure`).
 * At most 6 pages stay in memory; a new `deps` aborts everything in flight. `fetch` returning `null` means "nothing to ask".
 */
export function usePagedRows<T, X = undefined>(fetch: (offset: number, limit: number, signal: AbortSignal) => Promise<PageResult<T, X> | null>, deps: readonly unknown[], pageSize = 100): Paged<T, X> {
  const rows = useRef(new PagedRows<T>(pageSize, 6));
  const [st, setSt] = useState<{ total: number; version: number; loading: boolean; error: FriendlyError | null; extra: X | undefined }>({ total: 0, version: 0, loading: true, error: null, extra: undefined });
  const gen = useRef(0);
  const ctl = useRef<AbortController | null>(null);
  const run = useRef(fetch);
  run.current = fetch;
  const [attempt, setAttempt] = useState(0);

  const loadPage = useCallback((page: number) => {
    const g = gen.current;
    const signal = ctl.current!.signal;
    run.current(page * pageSize, pageSize, signal).then(
      (r) => {
        if (g !== gen.current) return;
        if (!r) { setSt((s) => ({ ...s, total: 0, loading: false, version: s.version + 1 })); return; }
        rows.current.set(page, r.rows);
        rows.current.total = r.total;
        setSt((s) => ({ total: r.total, version: s.version + 1, loading: false, error: null, extra: page === 0 ? r.extra : s.extra }));
      },
      (e: unknown) => {
        if (g !== gen.current || isCancelled(e)) return;
        rows.current.forget(page);
        setSt((s) => ({ ...s, loading: false, error: describeError(e) }));
      },
    );
  }, [pageSize]);

  useEffect(() => {
    gen.current++;
    ctl.current?.abort();
    ctl.current = new AbortController();
    rows.current.clear(0);
    setSt((s) => ({ ...s, loading: true, error: null }));
    loadPage(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt, loadPage, ...deps]);
  useEffect(() => () => { gen.current++; ctl.current?.abort(); }, []);

  const ensure = useCallback((i: number) => { if (rows.current.needs(i)) loadPage(rows.current.pageOf(i)); }, [loadPage]);
  const get = useCallback((i: number) => rows.current.get(i), []);
  const reload = useCallback(() => setAttempt((a) => a + 1), []);
  return { total: st.total, version: st.version, loading: st.loading, error: st.error, extra: st.extra, get, ensure, reload };
}

export function RowSkeleton() { return <div className="kp-row-skel" aria-hidden="true"><span /><span /></div>; }

export function Chip({ tone, children, title }: { tone: 'up' | 'down' | 'same'; children: ReactNode; title?: string }) {
  return <span className="kp-chip" data-tone={tone} title={title}>{children}</span>;
}
