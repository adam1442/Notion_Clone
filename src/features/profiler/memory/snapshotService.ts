import type { HeapQueries } from '../host/heapQueries';
import type { SnapshotInfo, SnapshotProgressEvent } from '../host/protocol';
import { describeError } from '../model/errors';
import { isCancelled } from '../cpu/asyncUtil';
import { useMem } from './memStore';

let controller: AbortController | null = null;

export async function loadSnapshots(heap: HeapQueries): Promise<void> {
  try {
    useMem.getState().setSnapshots(await heap.list());
  } catch (e) {
    if (!isCancelled(e)) useMem.setState({ loaded: true, takeError: friendly(e) });
  }
}

const friendly = (e: unknown): string => { const f = describeError(e); return `${f.message} ${f.hint}`.trim(); };

/** Takes one snapshot of `pid`; progress goes to the store. Resolves `null` when cancelled or failed (the store has the reason). */
export async function takeSnapshot(heap: HeapQueries, pid: number, o: { sessionId?: string | null; name?: string } = {}): Promise<SnapshotInfo | null> {
  if (useMem.getState().taking) return null;
  controller = new AbortController();
  useMem.setState({ taking: { phase: null, percent: null, objects: 0 }, takeError: null });
  try {
    const info = await heap.take(
      pid,
      { collectFirst: useMem.getState().collectFirst, name: o.name ?? null, sessionId: o.sessionId ?? null },
      { signal: controller.signal, onProgress: (p: SnapshotProgressEvent) => useMem.setState({ taking: { phase: p.phase, percent: p.percent, objects: p.objects } }) },
    );
    await loadSnapshots(heap);
    return info;
  } catch (e) {
    if (!isCancelled(e)) useMem.setState({ takeError: friendly(e) });
    return null;
  } finally {
    controller = null;
    useMem.setState({ taking: null });
  }
}

export function cancelTake(): void { controller?.abort(); }

export async function removeSnapshot(heap: HeapQueries, id: string): Promise<void> {
  try { await heap.remove(id); } catch (e) { useMem.setState({ takeError: friendly(e) }); }
  await loadSnapshots(heap);
}

export async function renameSnapshot(heap: HeapQueries, id: string, name: string): Promise<void> {
  try { await heap.rename(id, name.trim()); } catch (e) { useMem.setState({ takeError: friendly(e) }); }
  await loadSnapshots(heap);
}
