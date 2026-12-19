import { useCallback, useEffect, useState } from 'react';
import { notify } from '@/state/notifications.store';
import { useSetting } from '@/features/settings/api';
import { clearHistory, historyEvents, pruneAll, usage } from './service';
import { openRecent } from './uiStore';
import './history.css';

const mb = (n: number): string => `${(n / 1048576).toFixed(1)} MB`;

/** Disk usage meter + maintenance buttons (rendered above the generated Local History settings). */
export default function HistorySettingsPage() {
  const cap = useSetting<number>('history.maxTotalMB');
  const [u, setU] = useState<{ bytes: number; files: number; revisions: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(() => void usage().then(setU), []);
  useEffect(() => { refresh(); return historyEvents.changed.event(() => refresh()); }, [refresh]);
  const pct = u ? Math.min(100, (u.bytes / (cap * 1048576)) * 100) : 0;
  return (
    <div className="kk-clean" style={{ maxHeight: 'none', paddingBottom: 8 }}>
      <div>Disk usage: <b>{u ? mb(u.bytes) : '…'}</b> of {cap} MB · {u?.files ?? 0} files · {u?.revisions ?? 0} revisions</div>
      <div className="kk-meter"><div style={{ width: `${pct}%` }} /></div>
      <div style={{ display: 'flex', gap: 8 }}>
        <button disabled={busy} onClick={() => { setBusy(true); void pruneAll().then((r) => notify({ kind: 'info', title: 'Local History pruned', message: `${r.revisionsRemoved} revision(s) removed.`, timeoutMs: 3000 })).finally(() => { setBusy(false); refresh(); }); }}>Prune now</button>
        <button disabled={busy} onClick={() => { if (window.confirm('Delete ALL local history of every workspace? This cannot be undone.')) { setBusy(true); void clearHistory().finally(() => { setBusy(false); refresh(); }); } }}>Clear history…</button>
        <button onClick={() => openRecent(null, 'recent')}>Recent Changes…</button>
      </div>
      <div className="kk-hist-note">Stored under the data folder (portable: next to the exe) in <code>history/</code>. Writes happen in idle time, never while typing.</div>
    </div>
  );
}
