import { memo, useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { Button } from '@/ui/Button';
import { VirtualList } from '@/ui/VirtualList';
import { isCancelled, Latest, PagedRows } from '../../cpu/asyncUtil';
import { useCpuStore, type SortKey } from '../../cpu/cpuStore';
import { goToSource } from '../../cpu/sourceNav';
import { useCpuCtx, useDebounced } from '../../cpu/useCpu';
import type { DiffInfo, DiffRow, HotSpotRow } from '../../host/protocol';
import { describeError, type FriendlyError } from '../../model/errors';
import { useSessions } from '../../store/sessionsStore';
import { CPU } from '../../strings.cpu';
import { formatMs, formatPercent } from '../../ui/kit/chartMath';
import { Delayed, EmptyState, ExplainPopover, InlineAlert, Skeleton } from '../../ui/kit/kit';
import { ActionStrip, CodeBadge, HeatBar, MethodLabel, openMethodMenu, PlainHead, RowSkeleton, SortHead, toSelected } from './parts';

const PAGE = 100;
type Row = HotSpotRow | DiffRow;
const isDiff = (r: Row): r is DiffRow => 'deltaSelfPercent' in r;

const sign = (n: number): string => (n > 0 ? '+' : n < 0 ? '−' : '±');
/** Percentage-point change as text: sign and arrow carry the meaning, colour only repeats it. */
export const deltaText = (d: number): string => `${d > 0 ? '▲' : d < 0 ? '▼' : '•'} ${sign(d)}${formatPercent(Math.abs(d)).replace(/\s*%$/, '')} pp`;
export const deltaTone = (d: number): 'up' | 'down' | 'same' => (Math.abs(d) < 0.05 ? 'same' : d > 0 ? 'up' : 'down');

interface CellProps { row: Row; active: boolean; onOpen(r: Row): void; onMenu(e: MouseEvent, r: Row): void }

const HotRow = memo(function HotRow({ row, onOpen, onMenu }: CellProps) {
  if (isDiff(row)) {
    const tone = deltaTone(row.deltaSelfPercent);
    return (
      <div className="kp-hs kp-hs-diff" onDoubleClick={() => onOpen(row)} onContextMenu={(e) => onMenu(e, row)}>
        <span className="kp-hs-method"><MethodLabel method={row.method} />{row.status === 'onlyNow' && <span className="kp-pill">{CPU.badges.isNew}</span>}{row.status === 'onlyBefore' && <span className="kp-pill">{CPU.badges.gone}</span>}</span>
        <span className="kp-num">{formatPercent(row.selfPercentBefore)}</span>
        <span className="kp-num">{formatPercent(row.selfPercentNow)}</span>
        <span className="kp-delta" data-tone={tone}>{deltaText(row.deltaSelfPercent)}</span>
        <span className="kp-num kp-opt">{formatMs(row.selfMsNow)}</span>
        <span className="kp-opt"><CodeBadge user={row.method.isUserCode} /></span>
      </div>
    );
  }
  return (
    <div className="kp-hs" onDoubleClick={() => onOpen(row)} onContextMenu={(e) => onMenu(e, row)}>
      <span className="kp-hs-method"><HeatBar percent={row.percentSelf} /><MethodLabel method={row.method} />{row.method.isGenerated && <span className="kp-pill">{CPU.badges.generated}</span>}</span>
      <span className="kp-num" data-strong>{formatPercent(row.percentSelf)}</span>
      <span className="kp-num">{formatPercent(row.percentOfTotal)}</span>
      <span className="kp-num kp-opt">{formatMs(row.exclusiveMs)}</span>
      <span className="kp-num kp-opt">{formatMs(row.inclusiveMs)}</span>
      <span className="kp-opt"><CodeBadge user={row.method.isUserCode} /></span>
      <span className="kp-opt kp-module" dir="auto">{row.method.module}</span>
    </div>
  );
});

/** Table of methods ranked by time. Sorting, searching and paging are done by the host; only the pages near the viewport are held here. */
export default function HotSpotsView() {
  const { queries, rev, myCode, session } = useCpuCtx();
  const sort = useCpuStore((s) => s.sort);
  const search = useCpuStore((s) => s.search);
  const compareId = useCpuStore((s) => s.compareId);
  const selected = useCpuStore((s) => s.selected);
  const set = useCpuStore((s) => s.set);
  const sessions = useSessions((s) => s.list);
  const debounced = useDebounced(search, 250);
  const pages = useMemo(() => new PagedRows<Row>(PAGE, 6), []);
  const gen = useRef(new Latest());
  const token = useRef(0);
  const [ver, setVer] = useState(0);
  const [state, setState] = useState<{ loading: boolean; error: FriendlyError | null; info: DiffInfo | null }>({ loading: true, error: null, info: null });
  const [active, setActive] = useState(0);

  const fetchPage = useCallback((page: number, t: number): void => {
    const o = { offset: page * PAGE, limit: PAGE, filter: debounced || null };
    const run = compareId ? queries.diff(compareId, o) : queries.hotSpots({ ...o, sort, myCodeOnly: myCode });
    void (run as Promise<{ total: number; rows: Row[]; info?: DiffInfo }>).then(
      (r) => {
        if (!gen.current.isCurrent(t)) return;
        pages.total = r.total;
        pages.set(page, r.rows);
        setState((s) => ({ loading: false, error: null, info: r.info ?? s.info }));
        setVer((v) => v + 1);
      },
      (e: unknown) => {
        if (!gen.current.isCurrent(t)) return;
        pages.forget(page);
        if (!isCancelled(e)) setState((s) => ({ ...s, loading: false, error: describeError(e) }));
      },
    );
  }, [queries, pages, debounced, compareId, sort, myCode]);

  // A new filter, sort, search or recording: start again from the first page (the old pages are dropped, never mixed).
  useEffect(() => {
    token.current = gen.current.begin();
    pages.clear(PAGE);
    pages.needs(0);
    setState((s) => ({ loading: true, error: null, info: compareId ? s.info : null }));
    fetchPage(0, token.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rev, fetchPage]);
  useEffect(() => { const g = gen.current; return () => g.invalidate(); }, []);

  const open = useCallback((r: Row) => void goToSource(r.method), []);
  const menu = useCallback((e: MouseEvent, r: Row) => {
    e.preventDefault();
    const sel = isDiff(r) ? toSelected(r.method, r.selfMsNow) : toSelected(r.method, r.exclusiveMs, r.inclusiveMs);
    set({ selected: sel });
    openMethodMenu(e, sel);
  }, [set]);

  const renderRow = useCallback((index: number, isActive: boolean) => {
    const row = pages.get(index);
    if (!row) {
      if (pages.needs(index)) { const t = token.current; queueMicrotask(() => fetchPage(pages.pageOf(index), t)); }
      return <RowSkeleton />;
    }
    return <HotRow row={row} active={isActive} onOpen={open} onMenu={menu} />;
    // `ver` makes the rows redraw when a page arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pages, fetchPage, open, menu, ver]);

  const onActive = useCallback((i: number) => {
    setActive(i);
    const r = pages.get(i);
    if (r) set({ selected: isDiff(r) ? toSelected(r.method, r.selfMsNow) : toSelected(r.method, r.exclusiveMs, r.inclusiveMs) });
  }, [pages, set]);
  const onActivate = useCallback((i: number) => { const r = pages.get(i); if (r) open(r); }, [pages, open]);

  const clickSort = (key: SortKey): void => set({ sort: { key, desc: sort.key === key ? !sort.desc : key !== 'name' } });
  const others = sessions.filter((s) => s.sessionId !== session.sessionId);
  const total = pages.total;
  const baseline = compareId ? sessions.find((s) => s.sessionId === compareId) : null;

  return (
    <div className="kp-hs-wrap">
      <div className="kp-hs-tools">
        <input className="input kp-search" type="search" value={search} onChange={(e) => set({ search: e.target.value })} placeholder={CPU.filters.search} aria-label={CPU.filters.search} data-tooltip={CPU.filters.searchTip} />
        <span className="kp-grow" />
        <span className="kp-muted" aria-live="polite">{state.loading ? '' : CPU.hot.rowsOf(Math.min(total, pages.loadedPages * PAGE), total)}</span>
        {compareId ? (
          <Button size="sm" onClick={() => set({ compareId: null })}>{CPU.actions.stopCompare}</Button>
        ) : (
          <select className="input kp-select" aria-label={CPU.actions.compare} value="" disabled={others.length === 0} data-tooltip={others.length === 0 ? CPU.compare.none : CPU.actions.compare} onChange={(e) => e.target.value && set({ compareId: e.target.value })}>
            <option value="">{CPU.actions.compare}</option>
            {others.map((s) => <option key={s.sessionId} value={s.sessionId}>{s.title}</option>)}
          </select>
        )}
      </div>
      {compareId && (
        <InlineAlert tone="info" title={CPU.compare.title(baseline?.title ?? compareId)}>
          {CPU.compare.explain}{state.info ? ` ${CPU.compare.summary(formatMs(state.info.baselineTotalMs), formatMs(state.info.nowTotalMs))}` : ''}
        </InlineAlert>
      )}
      <div className={`kp-hs kp-hs-head${compareId ? ' kp-hs-diff' : ''}`} role="row">
        {compareId ? (
          <>
            <PlainHead label={CPU.cols.method} tip={CPU.colTips.method} />
            <PlainHead label={CPU.cols.before} tip={CPU.colTips.before} align="end" /><PlainHead label={CPU.cols.now} tip={CPU.colTips.now} align="end" /><PlainHead label={CPU.cols.change} tip={CPU.colTips.change} align="end" />
            <PlainHead label={CPU.cols.selfMs} tip={CPU.colTips.selfMs} align="end" /><PlainHead label={CPU.cols.kind} tip={CPU.colTips.kind} />
          </>
        ) : (
          <>
            <SortHead label={CPU.cols.method} tip={CPU.colTips.method} active={sort.key === 'name'} desc={sort.desc} onClick={() => clickSort('name')} />
            <SortHead label={CPU.cols.self} tip={CPU.colTips.self} align="end" active={sort.key === 'exclusive'} desc={sort.desc} onClick={() => clickSort('exclusive')} />
            <SortHead label={CPU.cols.total} tip={CPU.colTips.total} align="end" active={sort.key === 'inclusive'} desc={sort.desc} onClick={() => clickSort('inclusive')} />
            <PlainHead label={CPU.cols.selfMs} tip={CPU.colTips.selfMs} align="end" /><PlainHead label={CPU.cols.totalMs} tip={CPU.colTips.totalMs} align="end" />
            <PlainHead label={CPU.cols.kind} tip={CPU.colTips.kind} /><PlainHead label={CPU.cols.module} tip={CPU.colTips.module} />
          </>
        )}
      </div>
      <div className="kp-hs-list">
        {state.error ? (
          <InlineAlert tone="bad" title={state.error.message} actions={<Button size="sm" onClick={() => set({ search })}>{CPU.retry}</Button>}>{state.error.hint}</InlineAlert>
        ) : state.loading && total === 0 ? (
          <Delayed><Skeleton rows={8} height={20} /></Delayed>
        ) : total === 0 ? (
          <EmptyState icon="cpu" title={debounced ? CPU.hot.noMatch : compareId ? CPU.compare.empty : CPU.empty.title} text={debounced || compareId ? undefined : CPU.empty.text} />
        ) : (
          <VirtualList count={total} renderRow={renderRow} rowHeight={26} ariaLabel={CPU.hot.aria} activeIndex={active} onActiveIndexChange={onActive} onActivate={onActivate} className="kp-vlist" />
        )}
      </div>
      <ActionStrip sel={selected}><ExplainPopover text={CPU.timeHelp} /></ActionStrip>
    </div>
  );
}
