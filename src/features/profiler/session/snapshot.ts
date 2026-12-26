import { create } from 'zustand';
import type { ProfilerHostClient } from '../host/client';
import type { SnapshotInfo, SnapshotProgressEvent } from '../host/protocol';
import { describeError } from '../model/errors';
import { snapshotModeParams } from '../model/snapshotMode';
import { UI } from '../strings.ui';
import type { Paths } from './recorder';

export interface SnapshotState { busy: boolean; phase: string | null; percent: number | null; last: SnapshotInfo | null; error: string | null }
export const useSnapshot = create<SnapshotState>(() => ({ busy: false, phase: null, percent: null, last: null, error: null }));

const SNAPSHOT_TIMEOUT_MS = 5 * 60_000;

/** "Take a heap snapshot" of a running process. Garbage is collected first (the app pauses for a moment): only live objects remain. */
export async function takeHeapSnapshot(client: Pick<ProfilerHostClient, 'request' | 'on' | 'hold'>, paths: Paths, pid: number, sessionId: string | null = null): Promise<SnapshotInfo | null> {
  if (useSnapshot.getState().busy) return null;
  useSnapshot.setState({ busy: true, phase: UI.live.snapshotBusy, percent: null, error: null });
  const off = client.on('snapshot.progress', (d) => { const e = d as SnapshotProgressEvent; useSnapshot.setState({ phase: e.phase, percent: e.percent }); });
  const release = client.hold();
  try {
    const r = await client.request('snapshot.take', { pid, ...paths, sessionId, collectFirst: true, ...snapshotModeParams() }, { timeoutMs: SNAPSHOT_TIMEOUT_MS });
    useSnapshot.setState({ last: r.snapshot });
    return r.snapshot;
  } catch (e) {
    const f = describeError(e);
    useSnapshot.setState({ error: `${f.message} ${f.hint}`.trim() });
    return null;
  } finally {
    off();
    release();
    useSnapshot.setState({ busy: false, phase: null, percent: null });
  }
}
