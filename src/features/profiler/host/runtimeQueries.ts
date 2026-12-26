import { ProfilerError, type ProfilerHostClient } from './client';
import type { SessionRef } from './cpuQueries';
import type {
  AllocInfo, AllocSiteRow, AllocTypeRow, CounterRow, ExceptionGroupRow, ExceptionInfo, ExceptionRow, FreezeInfo, FreezeRow,
  GcEvent, GcInfo, JitRow, LargeAllocRow, LockInfo, LockRow, MarkerRow, PoolInfo, QueryParams, RuntimeResult, RuntimeView,
  StartupInfo, ThreadListRow, TimeRange,
} from './protocol';

/** The first query of a session analyses the whole trace. */
const ANALYSIS_TIMEOUT_MS = 10 * 60_000;

/** What the runtime views share; `range` is the brush of the master timeline. */
export interface RuntimeFilter {
  range: TimeRange | null;
  threads: number[] | null;
  userModules: string[] | null;
  outputDirs: string[] | null;
}

export const DEFAULT_RUNTIME_FILTER: RuntimeFilter = { range: null, threads: null, userModules: null, outputDirs: null };

export interface PageOptions { offset?: number; limit?: number; filter?: string }
type Options = PageOptions & Partial<Pick<QueryParams, 'sort' | 'points' | 'thresholdMs'>>;

/**
 * Typed `query` wrappers for the runtime-event views of one session. Same rules as `CpuQueries`: identical requests in
 * flight share one promise and a new filter cancels everything asked with the old one (`E_CANCELLED`).
 */
export class RuntimeQueries {
  private filter: RuntimeFilter;
  private abort = new AbortController();
  private readonly inFlight = new Map<string, Promise<unknown>>();

  constructor(private readonly client: Pick<ProfilerHostClient, 'request'>, private readonly ref: SessionRef, filter: Partial<RuntimeFilter> = {}) {
    this.filter = { ...DEFAULT_RUNTIME_FILTER, ...filter };
  }

  setFilter(next: Partial<RuntimeFilter>): void {
    const filter = { ...this.filter, ...next };
    if (JSON.stringify(filter) === JSON.stringify(this.filter)) return;
    this.filter = filter;
    this.cancel();
  }

  /** Cancels every request in flight. Call when the view closes. */
  cancel(): void {
    this.abort.abort();
    this.abort = new AbortController();
    this.inFlight.clear();
  }

  private query<Row, Info = undefined>(view: RuntimeView, options: Options = {}): Promise<RuntimeResult<Row, Info>> {
    const params: QueryParams = {
      view, ...this.ref, ...this.filter, mode: null, sort: null, offset: 0, limit: 0, filter: null, parentId: null,
      samples: null, includeIdle: false, myCodeOnly: false, collapseExternal: false, module: null, namespacePrefix: null,
      points: null, thresholdMs: null, compareSessionId: null, ...options,
    };
    const key = JSON.stringify(params);
    const running = this.inFlight.get(key) as Promise<RuntimeResult<Row, Info>> | undefined;
    if (running) return running;
    const signal = this.abort.signal;
    const promise = this.client
      .request('query', params, { signal, timeoutMs: ANALYSIS_TIMEOUT_MS })
      .then((result) => {
        // An answer that raced the cancellation belongs to the old filter: never show it.
        if (signal.aborted) throw new ProfilerError('E_CANCELLED', 'The request was cancelled.');
        return result as unknown as RuntimeResult<Row, Info>;
      })
      .finally(() => {
        if (this.inFlight.get(key) === promise) this.inFlight.delete(key);
      });
    this.inFlight.set(key, promise);
    return promise;
  }

  gcEvents(o: PageOptions & { sortByPause?: boolean } = {}) {
    const { sortByPause, ...page } = o;
    return this.query<GcEvent, GcInfo>('gc.events', { ...page, sort: sortByPause ? { key: 'pause', desc: true } : null });
  }
  allocationTypes(page: PageOptions = {}) { return this.query<AllocTypeRow, AllocInfo>('alloc.types', page); }
  allocationSites(page: PageOptions = {}) { return this.query<AllocSiteRow, AllocInfo>('alloc.callsites', page); }
  largeAllocations(page: PageOptions = {}) { return this.query<LargeAllocRow, AllocInfo>('alloc.large', page); }
  exceptionGroups(page: PageOptions = {}) { return this.query<ExceptionGroupRow, ExceptionInfo>('exceptions.group', page); }
  exceptions(page: PageOptions = {}) { return this.query<ExceptionRow, ExceptionInfo>('exceptions.list', page); }
  locks(page: PageOptions = {}) { return this.query<LockRow, LockInfo>('locks.list', page); }
  threads(page: PageOptions = {}) { return this.query<ThreadListRow, PoolInfo>('threads.list', page); }
  startup(page: PageOptions = {}) { return this.query<JitRow, StartupInfo>('startup.summary', page); }
  counters(page: PageOptions = {}) { return this.query<CounterRow>('counters.list', page); }
  counterSeries(names: string[], points: number | null = null) { return this.query<never>('counters.series', { filter: names.join(','), points }); }
  uiFreezes(o: PageOptions & { thresholdMs?: number } = {}) { return this.query<FreezeRow, FreezeInfo>('ui.freezes', o); }
  timeline(points: number | null = null) { return this.query<never>('timeline.series', { points }); }
  markers(page: PageOptions = {}) { return this.query<MarkerRow>('timeline.markers', { limit: 500, ...page }); }
}
