import { useEffect, useMemo, useState } from 'react';
import { notify } from '@/state/notifications.store';
import { Dialog } from '@/ui/Dialog';
import { basename, relative } from '@/platform/path';
import { useWorkspace } from '@/state/workspace.store';
import { deletedUnder, historyEvents, recentChanges, recoverDeleted, restoreRevision, listRevisions } from './service';
import type { IndexEntry } from './types';
import { openHistory } from './uiStore';
import './history.css';

/** Folder history (“Recent Changes”) and “Recover Deleted Files…”. */
export default function RecentDialog({ folder, mode, onClose }: { folder: string | null; mode: 'recent' | 'deleted'; onClose(): void }) {
  const [rows, setRows] = useState<IndexEntry[]>([]);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState('');
  const [tick, setTick] = useState(0);
  const root = useWorkspace((s) => s.root) ?? '';
  useEffect(() => historyEvents.changed.event(() => setTick((t) => t + 1)), []);
  useEffect(() => {
    let dead = false;
    void (mode === 'deleted' ? deletedUnder(folder) : recentChanges(folder)).then((r) => !dead && setRows(r));
    return () => { dead = true; };
  }, [folder, mode, tick]);
  const shown = useMemo(() => rows.filter((r) => !filter || r.path.toLowerCase().includes(filter.toLowerCase())), [rows, filter]);
  const toggle = (p: string): void => setChecked((s) => { const n = new Set(s); if (n.has(p)) n.delete(p); else n.add(p); return n; });

  const recover = async (): Promise<void> => {
    let ok = 0;
    for (const p of checked) if (await recoverDeleted(p)) ok++;
    notify({ kind: ok ? 'success' : 'warning', title: 'Recover deleted files', message: `${ok} of ${checked.size} file(s) recovered.`, timeoutMs: 3500 });
    setChecked(new Set());
    setTick((t) => t + 1);
  };
  const restoreLatest = async (p: string): Promise<void> => {
    const revs = await listRevisions(p);
    const prev = revs.filter((r) => !r.deleted)[1] ?? revs.find((r) => !r.deleted);
    if (prev) { await restoreRevision(p, prev, 'Before quick restore'); notify({ kind: 'info', title: 'Restored previous revision', message: basename(p), timeoutMs: 2500 }); }
  };

  const buttons = mode === 'deleted'
    ? [{ id: 'rec', label: `Recover (${checked.size})`, primary: true, disabled: checked.size === 0, onClick: () => void recover() }, { id: 'c', label: 'Close', onClick: onClose }]
    : [{ id: 'c', label: 'Close', primary: true, onClick: onClose }];
  return (
    <Dialog open title={`${mode === 'deleted' ? 'Recover Deleted Files' : 'Recent Changes'} — ${folder ? basename(folder) : 'workspace'}`} onClose={onClose} width={760} buttons={buttons}>
      <div className="kk-hist-tools"><input placeholder="Filter…" value={filter} onChange={(e) => setFilter(e.target.value)} style={{ flex: 1 }} aria-label="Filter" /><span className="kk-hist-note">{shown.length} file(s)</span></div>
      <div className="kk-hist-list" style={{ width: 'auto', height: 'min(56vh, 480px)' }}>
        {shown.length === 0 && <div className="kk-hist-empty">{mode === 'deleted' ? 'No deleted files with history in this folder.' : 'No recorded changes in this folder yet.'}</div>}
        {shown.map((r) => (
          <div key={r.path} className={`kk-rec-row${r.deleted ? ' deleted' : ''}`} aria-selected={checked.has(r.path)}>
            {mode === 'deleted' && <input type="checkbox" checked={checked.has(r.path)} onChange={() => toggle(r.path)} aria-label={`Select ${basename(r.path)}`} />}
            <span className="grow" title={r.path}>{root ? relative(root, r.path) : r.path}{r.deleted ? '  (deleted)' : ''}</span>
            <span className="kk-hist-note">{new Date(r.ts).toLocaleString()} · {r.n} rev</span>
            <button onClick={() => openHistory({ path: r.path })}>History</button>
            {mode === 'recent' && !r.deleted && <button title="Restore the revision before the newest one" onClick={() => void restoreLatest(r.path)}>Undo last</button>}
          </div>
        ))}
      </div>
    </Dialog>
  );
}
