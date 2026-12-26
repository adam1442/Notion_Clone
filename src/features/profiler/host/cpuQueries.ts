import { ProfilerError, type ProfilerHostClient } from './client';
import type { AnalyzeProgressEvent, CallTreeRow, CpuView, DiffInfo, DiffRow, FlameRow, HotSpotRow, LineRow, Method, QueryParams, QueryResult, SampleFilter, Session, ThreadRow, TimeRange } from './protocol';

/** The first query of a session analyses the whole trace. */
const ANALYSIS_TIMEOUT_MS = 10 * 60_000;

export interface SessionRef { sessionId: string; sessionsDir: string; workspaceKey: string }

/** What every view shares; `range` is the brush of the master timeline. */
export interface CpuFilter {
  range: TimeRange | null;
  threads: number[] | null;
  samples: SampleFilter;
  includeIdle: boolean;
  collapseExternal: boolean;
  userModules: string[] | null;
  outputDirs: string[] | null;
}

export const DEFAULT_CPU_FILTER: CpuFilter = { range: null, threads: null, samples: 'all', includeIdle: false, collapseExternal: false, userModules: null, outputDirs: null };

type Options = Partial<Pick<QueryParams, 'mode' | 'sort' | 'offset' | 'limit' | 'filter' | 'parentId' | 'myCodeOnly' | 'module' | 'namespacePrefix' | 'compareSessionId'>>;
export interface Page { offset?: number; limit?: number }

/**
 * Typed `query` wrappers for one session. Identical requests in flight share one promise; changing the filter (for
 * example the selected time range) cancels everything that was asked with the old one (rejects with `E_CANCELLED`).
 */
export class CpuQueries {
  private filter: CpuFilter;
  private abort = new AbortController();
  private readonly inFlight = new Map<string, Promise<unknown>>();

  constructor(private readonly client: Pick<ProfilerHostClient, 'request' | 'on'>, private readonly ref: SessionRef, filter: Partial<CpuFilter> = {}) {
    this.filter = { ...DEFAULT_CPU_FILTER, ...filter };
  }

  setFilter(next: Partial<CpuFilter>): void {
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

  private share<T>(key: string, start: (signal: AbortSignal) => Promise<T>): Promise<T> {
    const running = this.inFlight.get(key) as Promise<T> | undefined;
    if (running) return running;
    const { signal } = this.abort;
    const forget = (): void => { if (this.inFlight.get(key) === p) this.inFlight.delete(key); };
    const p: Promise<T> = start(signal).then(
      (value) => {
        forget();
        // The answer can cross the cancellation on the wire; a stale page must never reach the view.
        if (signal.aborted) throw new ProfilerError('E_CANCELLED', 'The selection changed.');
        return value;
      },
      (error: unknown) => { forget(); throw error; },
    );
    this.inFlight.set(key, p);
    return p;
  }

  private query<Row>(view: CpuView, o: Options = {}): Promise<QueryResult<Row>> {
    const params: QueryParams = {
      view, ...this.ref, ...this.filter, mode: null, sort: null, offset: 0, limit: 0, filter: null, parentId: null,
      myCodeOnly: false, module: null, namespacePrefix: null, points: null, thresholdMs: null, compareSessionId: null, ...o,
    };
    return this.share(JSON.stringify(params), (signal) => this.client.request('query', params, { signal, timeoutMs: ANALYSIS_TIMEOUT_MS }) as Promise<QueryResult<Row>>);
  }

  /** Builds the analysis cache (a no-op when it exists). */
  async analyze(onProgress?: (p: AnalyzeProgressEvent) => void): Promise<Session> {
    const off = onProgress ? this.client.on('analyze.progress', (d) => onProgress(d as AnalyzeProgressEvent)) : undefined;
    try {
      return await this.share('analyze', async (signal) => (await this.client.request('analyze.start', this.ref, { signal, timeoutMs: ANALYSIS_TIMEOUT_MS })).summary);
    } finally {
      off?.();
    }
  }

  hotSpots(o: Page & Pick<Options, 'sort' | 'filter' | 'myCodeOnly' | 'module' | 'namespacePrefix'> = {}): Promise<QueryResult<HotSpotRow>> { return this.query('cpu.hotspots', o); }
  /** Change per method against another recording (`baselineId` = the "before"). The open session is "now". */
  async diff(baselineId: string, o: Page & Pick<Options, 'filter'> = {}): Promise<QueryResult<DiffRow> & { info: DiffInfo }> {
    return (await this.query<DiffRow>('cpu.diff', { ...o, compareSessionId: baselineId })) as unknown as QueryResult<DiffRow> & { info: DiffInfo };
  }
  callTree(parentId: number | null = null, page: Page = {}): Promise<QueryResult<CallTreeRow>> { return this.query('cpu.calltree', { ...page, parentId }); }
  bottomUp(parentId: number | null = null, page: Page = {}): Promise<QueryResult<CallTreeRow>> { return this.query('cpu.calltree', { ...page, parentId, mode: 'bottomUp' }); }
  hotPath(parentId: number | null = null): Promise<QueryResult<CallTreeRow>> { return this.query('cpu.calltree', { parentId, mode: 'hotPath' }); }
  callers(methodId: number, parentId: number | null = null, page: Page = {}): Promise<QueryResult<CallTreeRow>> { return this.query('cpu.callers', { ...page, parentId, filter: String(methodId) }); }
  callees(methodId: number, parentId: number | null = null, page: Page = {}): Promise<QueryResult<CallTreeRow>> { return this.query('cpu.callees', { ...page, parentId, filter: String(methodId) }); }
  flame(parentId: number | null = null, limit = 0): Promise<QueryResult<FlameRow>> { return this.query('cpu.flame', { parentId, limit }); }
  threads(): Promise<QueryResult<ThreadRow>> { return this.query('cpu.threads'); }
  lines(methodId: number): Promise<QueryResult<LineRow>> { return this.query('cpu.lines', { filter: String(methodId) }); }
  timeline(): Promise<QueryResult<never>> { return this.query('timeline.series'); }

  resolveSymbols(methodIds: number[]): Promise<Method[]> {
    const params = { ...this.ref, methodIds: methodIds.slice(0, 200), outputDirs: this.filter.outputDirs, userModules: this.filter.userModules };
    return this.share(`symbols ${JSON.stringify(params)}`, async (signal) => (await this.client.request('symbols.resolve', params, { signal, timeoutMs: ANALYSIS_TIMEOUT_MS })).methods);
  }
}
