import { lazy, Suspense, useEffect } from 'react';
import { HeapProvider } from '../../memory/HeapProvider';
import { useMem, type MemTab } from '../../memory/memStore';
import { nearestByTime } from '../../runtime/freezeLogic';
import { useFocus } from '../../store/focusStore';
import { MEM } from '../../strings.mem';
import { Delayed, InlineAlert, Segmented, Skeleton } from '../../ui/kit/kit';
import SnapshotBar from './SnapshotBar';
import '../pages.css';

const TypesTable = lazy(() => import('./TypesTable'));
const DiffView = lazy(() => import('./DiffView'));
const DominatorsView = lazy(() => import('./DominatorsView'));
const LeakAssistant = lazy(() => import('./LeakAssistant'));
const InstancesDrawer = lazy(() => import('./InstancesDrawer'));
const RetentionViewer = lazy(() => import('./RetentionViewer'));

const TABS: readonly MemTab[] = ['types', 'diff', 'dominators', 'leak'];

/** A click on a snapshot flag of the master timeline selects that snapshot. */
function useFocusSnapshot(): void {
  const nonce = useFocus((s) => s.nonce);
  useEffect(() => {
    const ev = useFocus.getState().event;
    if (!ev || ev.kind !== 'snapshot') return;
    const { snapshots, set } = useMem.getState();
    const i = nearestByTime(snapshots.filter((s) => s.atMs !== null), ev.startMs, (s) => s.atMs ?? 0, () => 0);
    const hit = snapshots.filter((s) => s.atMs !== null)[i];
    if (hit) set({ viewId: hit.snapshotId });
  }, [nonce]);
}

function Shell() {
  const tab = useMem((s) => s.tab);
  const set = useMem((s) => s.set);
  const why = useMem((s) => s.why);
  const instances = useMem((s) => s.instances);
  const viewId = useMem((s) => s.viewId);
  const view = useMem((s) => s.snapshots.find((x) => x.snapshotId === s.viewId));
  useFocusSnapshot();
  const side = why ?? instances;
  return (
    <div className="kp-mem" data-side={side ? 'on' : 'off'}>
      <div className="kp-mem-main">
        <div className="kp-cpu-head">
          <Segmented<MemTab> label={MEM.title} value={tab} onChange={(v) => set({ tab: v })} options={TABS.map((t) => ({ value: t, label: MEM.tabs[t], title: MEM.tabTips[t] }))} />
        </div>
        <SnapshotBar />
        {view?.partial && <InlineAlert tone="warn" title="Partial snapshot">{view.partialReason ?? MEM.quality.partial}</InlineAlert>}
        <div className="kp-mem-body">
          <Suspense fallback={<Delayed><Skeleton rows={6} height={18} /></Delayed>}>
            {tab === 'types' ? <TypesTable /> : tab === 'diff' ? <DiffView /> : tab === 'dominators' ? <DominatorsView key={viewId} /> : <LeakAssistant />}
          </Suspense>
        </div>
      </div>
      {side && (
        <aside className="kp-mem-side" aria-label={why ? MEM.path.title : MEM.instances.title}>
          <Suspense fallback={<Delayed><Skeleton rows={5} height={24} /></Delayed>}>
            {why ? <RetentionViewer key={`${why.snapshotId}:${why.typeId}:${why.type}:${why.address ?? ''}`} target={why} /> : instances ? <InstancesDrawer key={`${instances.snapshotId}:${instances.typeId}`} target={instances} /> : null}
          </Suspense>
        </aside>
      )}
    </div>
  );
}

/** The Memory page: snapshots, types, comparison, retention paths, retained sizes and the leak assistant. */
export default function MemoryView() {
  return <HeapProvider><Shell /></HeapProvider>;
}
