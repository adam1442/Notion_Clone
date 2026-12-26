import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/ui/Button';
import { profilerHost } from '../host/client';
import type { Session } from '../host/protocol';
import { getPaths } from '../session/paths';
import { formatMB } from '../ui/kit/chartMath';
import { useOverlay } from '../ide/overlayStore';

/** Pure: which sessions a cleanup removes (older than `days`, or all when `days` is 0). */
export function cleanupSet(list: readonly Session[], days: number, now = Date.now()): Session[] {
  if (days <= 0) return [...list];
  return list.filter((s) => { const t = Date.parse(s.createdUtc); return Number.isFinite(t) && now - t > days * 86_400_000; });
}
export const totalBytes = (list: readonly Pick<Session, 'fileBytes'>[]): number => list.reduce((a, s) => a + (s.fileBytes || 0), 0);

/** Extra panel of Settings ▸ Tools ▸ Profiler: how much space recordings use, and "Clean up recordings". */
export default function ProfilerSettingsPage() {
  const [list, setList] = useState<Session[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [armed, setArmed] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const ignored = useOverlay((s) => s.ignored);

  const load = useCallback(async () => {
    try {
      const p = await getPaths();
      const r = await profilerHost.request('session.list', { ...p, offset: 0, limit: 500 });
      setList(r.sessions); setErr(null);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Could not read the recordings.'); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const run = async (days: number): Promise<void> => {
    if (armed !== days) { setArmed(days); return; }
    setBusy(true); setArmed(null);
    try {
      const p = await getPaths();
      for (const s of cleanupSet(list ?? [], days)) await profilerHost.request('session.delete', { sessionId: s.sessionId, sessionsDir: p.sessionsDir, workspaceKey: p.workspaceKey });
      useOverlay.getState().clear();
    } catch (e) { setErr(e instanceof Error ? e.message : 'Cleanup failed.'); } finally { setBusy(false); void load(); }
  };

  const old = list ? cleanupSet(list, 14) : [];
  return (
    <section aria-labelledby="prof-clean" style={{ padding: '8px 0 16px' }}>
      <h3 id="prof-clean" style={{ margin: '0 0 6px' }}>Recordings on this PC</h3>
      {err && <p role="alert" style={{ color: 'var(--error)' }}>{err}</p>}
      <p style={{ color: 'var(--text-2)', margin: '0 0 8px' }}>
        {list === null ? 'Reading…' : `${list.length} recording${list.length === 1 ? '' : 's'} for this folder, ${formatMB(totalBytes(list))} on disk. The oldest are deleted automatically when the disk-space limit below is reached.`}
      </p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <Button disabled={busy || old.length === 0} onClick={() => void run(14)}>{armed === 14 ? `Click again: delete ${old.length} (${formatMB(totalBytes(old))})` : `Clean up recordings older than 14 days (${old.length})`}</Button>
        <Button disabled={busy || !list?.length} onClick={() => void run(0)}>{armed === 0 ? `Click again: delete all ${list?.length ?? 0}` : 'Delete all recordings'}</Button>
        {armed !== null && <Button onClick={() => setArmed(null)}>Cancel</Button>}
      </div>
      {ignored.length > 0 && (
        <p style={{ color: 'var(--text-2)', marginTop: 12 }}>
          {ignored.length} kind{ignored.length === 1 ? '' : 's'} of finding hidden from Problems. <Button onClick={() => useOverlay.getState().setIgnored([])}>Show them again</Button>
        </p>
      )}
    </section>
  );
}
