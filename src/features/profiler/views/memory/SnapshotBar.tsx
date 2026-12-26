import { useMemo, useState } from 'react';
import { Button } from '@/ui/Button';
import { useHeapCtx } from '../../memory/HeapProvider';
import { formatBytes, spaced } from '../../memory/memLogic';
import { snapshotName, useMem } from '../../memory/memStore';
import { cancelTake, removeSnapshot, renameSnapshot, takeSnapshot } from '../../memory/snapshotService';
import { currentPid } from '../../session/service';
import { useLive } from '../../store/liveStore';
import { useRecording } from '../../store/recordingStore';
import { MEM } from '../../strings.mem';
import { Badge, ExplainPopover, InlineAlert, KpIcon } from '../../ui/kit/kit';
import { useTargets } from '../TargetPicker';
import type { SnapshotInfo } from '../../host/protocol';

const S = MEM.snap;

/** The pid a snapshot would be taken from, and the session it belongs to while recording. Reactive to the live monitor and the recorder. */
export function useSnapshotTarget(): { pid: number | null; sessionId: string | null } {
  const rec = useRecording((s) => s.m);
  const liveStatus = useLive((s) => s.status);
  const livePid = useLive((s) => s.pid);
  const { target } = useTargets();
  return useMemo(() => {
    const pid = currentPid() ?? (target?.kind === 'process' ? target.pid : null);
    return { pid, sessionId: rec.state === 'recording' ? rec.sessionId ?? null : null };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rec, liveStatus, livePid, target]);
}

const time = (utc: string): string => { const d = new Date(utc); return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }); };

function Item({ s, a, b, view, onRename, onDelete }: { s: SnapshotInfo; a: boolean; b: boolean; view: boolean; onRename(name: string): void; onDelete(): void }) {
  const set = useMem((x) => x.set);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(snapshotName(s));
  const [confirm, setConfirm] = useState(false);
  return (
    <li className="kp-snap" data-view={view || undefined}>
      <div className="kp-snap-main">
        {editing ? (
          <form className="kp-row" onSubmit={(e) => { e.preventDefault(); onRename(name); setEditing(false); }}>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} aria-label={S.renameLabel} autoFocus maxLength={80} />
            <Button size="sm" type="submit" variant="primary">{S.save}</Button>
          </form>
        ) : (
          <button type="button" className="kp-snap-name" onClick={() => set({ viewId: s.snapshotId })} aria-pressed={view} title={S.view}><KpIcon name="snapshot" size={13} /> <strong dir="auto">{snapshotName(s)}</strong></button>
        )}
        <span className="kp-muted kp-snap-meta">{S.meta(spaced(s.objectCount), formatBytes(s.totalBytes), time(s.takenUtc))} · {S.onDisk(formatBytes(s.fileBytes))} · {S.paused(`${Math.round(s.pauseMs)} ms`)}</span>
        {s.partial && <Badge kind="warning" title={s.partialReason ?? S.partial}>Partial</Badge>}
        {!s.collected && <Badge kind="info" title={S.garbageNote}>No GC first</Badge>}
      </div>
      <div className="kp-snap-actions">
        <button type="button" className="kp-pill" aria-pressed={a} title={S.pickA} aria-label={`${S.pickA}: ${snapshotName(s)}`} onClick={() => set({ a: a ? null : s.snapshotId })}>{S.a}</button>
        <button type="button" className="kp-pill" aria-pressed={b} title={S.pickB} aria-label={`${S.pickB}: ${snapshotName(s)}`} onClick={() => set({ b: b ? null : s.snapshotId })}>{S.b}</button>
        <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>{S.rename}</Button>
        {confirm ? (
          <Button size="sm" onClick={() => { setConfirm(false); onDelete(); }}>{S.confirmDelete}</Button>
        ) : <Button size="sm" variant="ghost" onClick={() => setConfirm(true)} aria-label={`${S.del} ${snapshotName(s)}`}><KpIcon name="trash" size={13} /></Button>}
      </div>
    </li>
  );
}

/** Take snapshot (progress, cancel, result) and the list of snapshots with A / B pickers. */
export default function SnapshotBar() {
  const { heap } = useHeapCtx();
  const snapshots = useMem((s) => s.snapshots);
  const a = useMem((s) => s.a);
  const b = useMem((s) => s.b);
  const viewId = useMem((s) => s.viewId);
  const taking = useMem((s) => s.taking);
  const takeError = useMem((s) => s.takeError);
  const collectFirst = useMem((s) => s.collectFirst);
  const set = useMem((s) => s.set);
  const { pid, sessionId } = useSnapshotTarget();
  const [last, setLast] = useState<SnapshotInfo | null>(null);

  const take = async (): Promise<void> => {
    if (!pid) return;
    const info = await takeSnapshot(heap, pid, { sessionId });
    if (info) { setLast(info); set({ viewId: info.snapshotId }); }
  };
  return (
    <section className="kp-snapbar" aria-label={S.list}>
      <div className="kp-row">
        {taking ? (
          <Button onClick={cancelTake}><KpIcon name="stop" size={13} /> {S.cancel}</Button>
        ) : (
          <Button variant="primary" onClick={() => void take()} disabled={!pid} data-tooltip={!pid ? S.noApp : undefined}><KpIcon name="snapshot" size={13} /> {S.take}</Button>
        )}
        <label className="kp-check" data-tooltip={S.collectHint}>
          <input type="checkbox" checked={collectFirst} onChange={(e) => set({ collectFirst: e.target.checked })} disabled={!!taking} /> {S.collect}
        </label>
        <ExplainPopover text={S.collectHint} />
        {taking && (
          <span className="kp-snap-progress" role="status" aria-live="polite">
            <span>{S.taking} {taking.phase ?? ''} {taking.percent !== null ? `${Math.round(taking.percent)} %` : ''}{taking.objects > 0 ? ` · ${spaced(taking.objects)}` : ''}</span>
            <span className="kp-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={taking.percent ?? undefined}><span style={{ width: `${taking.percent ?? 5}%` }} /></span>
          </span>
        )}
      </div>
      {!pid && !taking && <p className="kp-sub">{S.noApp}</p>}
      {takeError && <InlineAlert tone="bad" live actions={<Button size="sm" variant="ghost" onClick={() => set({ takeError: null })}>OK</Button>}>{takeError}</InlineAlert>}
      {last && !taking && <p className="kp-sub" role="status">{S.result(`${Math.round(last.pauseMs)} ms`, formatBytes(last.totalBytes), spaced(last.objectCount))}</p>}
      {snapshots.length === 0 ? (
        <p className="kp-sub"><strong>{S.none}.</strong> {S.noneText}</p>
      ) : (
        <ul className="kp-list kp-snaps" aria-label={S.list}>
          {snapshots.map((s) => (
            <Item key={s.snapshotId} s={s} a={a === s.snapshotId} b={b === s.snapshotId} view={viewId === s.snapshotId}
              onRename={(n) => void renameSnapshot(heap, s.snapshotId, n)} onDelete={() => void removeSnapshot(heap, s.snapshotId)} />
          ))}
        </ul>
      )}
    </section>
  );
}
