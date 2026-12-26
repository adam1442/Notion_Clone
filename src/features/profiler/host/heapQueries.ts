import { snapshotModeParams } from '../model/snapshotMode';
import type { ProfilerHostClient, RequestOptions } from './client';
import type { HeapFilter, HeapRef, SnapshotProgressEvent, SnapshotTakeParams } from './protocol';

/** Writing a dump and walking a large heap takes a while on a weak PC. */
const SNAPSHOT_TIMEOUT_MS = 10 * 60_000;
/** The first query of a snapshot reads its columns from disk. */
const QUERY_TIMEOUT_MS = 2 * 60_000;

export type TakeSnapshotOptions = Omit<SnapshotTakeParams, keyof HeapRef | 'pid'> & { /** Attach the snapshot to a recording (while it is running). */ sessionId?: string | null };

/** Typed `snapshot.*` / `heap.*` wrappers for one workspace (optionally one session). */
export class HeapQueries {
  constructor(private readonly client: Pick<ProfilerHostClient, 'request' | 'on'>, private readonly ref: HeapRef) {}

  /** Takes a snapshot. Abort `signal` to cancel; nothing is left on disk then. */
  async take(pid: number, options: TakeSnapshotOptions = {}, o: { signal?: AbortSignal; onProgress?: (p: SnapshotProgressEvent) => void } = {}) {
    const off = o.onProgress ? this.client.on('snapshot.progress', (data) => o.onProgress?.(data as SnapshotProgressEvent)) : null;
    try {
      const params: SnapshotTakeParams = { collectFirst: true, ...snapshotModeParams(), ...options, ...this.ref, pid };
      return (await this.client.request('snapshot.take', params, { signal: o.signal, timeoutMs: SNAPSHOT_TIMEOUT_MS })).snapshot;
    } finally {
      off?.();
    }
  }

  private options(signal?: AbortSignal): RequestOptions {
    return { signal, timeoutMs: QUERY_TIMEOUT_MS };
  }

  async list() {
    return (await this.client.request('snapshot.list', this.ref)).snapshots;
  }

  async remove(snapshotId: string): Promise<void> {
    await this.client.request('snapshot.delete', { ...this.ref, snapshotId });
  }

  async rename(snapshotId: string, name: string) {
    return (await this.client.request('snapshot.rename', { ...this.ref, snapshotId, name })).snapshot;
  }

  summary(snapshotId: string, filter: HeapFilter = {}, signal?: AbortSignal) {
    return this.client.request('heap.summary', { ...this.ref, ...filter, snapshotId }, this.options(signal));
  }

  types(snapshotId: string, filter: HeapFilter = {}, signal?: AbortSignal) {
    return this.client.request('heap.types', { ...this.ref, ...filter, snapshotId }, this.options(signal));
  }

  instances(snapshotId: string, typeId: number, filter: HeapFilter = {}, signal?: AbortSignal) {
    return this.client.request('heap.instances', { ...this.ref, ...filter, snapshotId, typeId }, this.options(signal));
  }

  object(snapshotId: string, address: string, signal?: AbortSignal) {
    return this.client.request('heap.object', { ...this.ref, snapshotId, address }, this.options(signal));
  }

  /** `a` is the older snapshot. Rows are per type: objects cannot be matched across snapshots. */
  diff(a: string, b: string, filter: HeapFilter = {}, signal?: AbortSignal) {
    return this.client.request('heap.diff', { ...this.ref, ...filter, a, b }, this.options(signal));
  }

  /** Types that grew in every step; `ids` are 3 or more snapshots, oldest first. */
  trend(ids: string[], filter: HeapFilter = {}, signal?: AbortSignal) {
    return this.client.request('heap.trend', { ...this.ref, ...filter, ids }, this.options(signal));
  }
}
