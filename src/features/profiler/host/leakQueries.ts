import type { ProfilerHostClient } from './client';
import type { HeapFilter, HeapProgressEvent, HeapRef, LeakParams } from './protocol';

/** The first analysis of a large snapshot builds the dominator tree. */
const ANALYSIS_TIMEOUT_MS = 5 * 60_000;

export interface AnalysisOptions {
  signal?: AbortSignal;
  onProgress?: (p: HeapProgressEvent) => void;
}

export interface PathTarget { typeId?: number; objectIndex?: number; address?: string; maxPaths?: number; maxDepth?: number }

/** Typed wrappers for retention paths, retained sizes and leak detection. */
export class LeakQueries {
  constructor(private readonly client: Pick<ProfilerHostClient, 'request' | 'on'>, private readonly ref: HeapRef) {}

  private async run<T>(send: (o: { signal?: AbortSignal; timeoutMs: number }) => Promise<T>, o: AnalysisOptions): Promise<T> {
    const off = o.onProgress ? this.client.on('heap.progress', (data) => o.onProgress?.(data as HeapProgressEvent)) : null;
    try {
      return await send({ signal: o.signal, timeoutMs: ANALYSIS_TIMEOUT_MS });
    } finally {
      off?.();
    }
  }

  private params(extra: Omit<LeakParams, keyof HeapRef>): LeakParams {
    return { ...this.ref, ...extra };
  }

  /** Why is this object (or are these objects of a type) still alive? */
  paths(snapshotId: string, target: PathTarget, o: AnalysisOptions = {}) {
    return this.run((r) => this.client.request('heap.paths', this.params({ ...target, snapshotId }), r), o);
  }

  /** Children of `parent` in the dominator tree (the top level without it); `typeId` opens a type group. */
  dominators(snapshotId: string, page: { parent?: number; typeId?: number; offset?: number; limit?: number } = {}, o: AnalysisOptions = {}) {
    return this.run((r) => this.client.request('heap.dominators', this.params({ ...page, snapshotId }), r), o);
  }

  retainedByType(snapshotId: string, filter: HeapFilter = {}, o: AnalysisOptions = {}) {
    return this.run((r) => this.client.request('heap.retainedByType', this.params({ ...filter, snapshotId }), r), o);
  }

  topRetained(snapshotId: string, filter: HeapFilter = {}, o: AnalysisOptions = {}) {
    return this.run((r) => this.client.request('heap.topRetained', this.params({ ...filter, snapshotId }), r), o);
  }

  /** `ids` are 2 or more snapshots, oldest first. */
  candidates(ids: string[], options: HeapFilter & { minGrowthCount?: number; minGrowthBytes?: number } = {}, o: AnalysisOptions = {}) {
    return this.run((r) => this.client.request('heap.leakCandidates', this.params({ ...options, ids }), r), o);
  }

  /** Heuristic findings for one snapshot; `baseline` is an older one for the "more windows than before" rule. */
  findings(snapshotId: string, baseline?: string, filter: HeapFilter = {}, o: AnalysisOptions = {}) {
    return this.run((r) => this.client.request('heap.findings', this.params({ ...filter, snapshotId, a: baseline }), r), o);
  }
}
