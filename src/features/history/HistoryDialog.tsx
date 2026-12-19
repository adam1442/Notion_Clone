import { useCallback, useEffect, useMemo, useState } from 'react';
import { platformReady } from '@/app/services';
import { notify } from '@/state/notifications.store';
import { Dialog } from '@/ui/Dialog';
import { writeClipboard } from '@/ui/clipboard';
import { basename } from '@/platform/path';
import { decodeBytes, encodeText } from '@/features/editor/io/encoding';
import { getDoc, getDocState } from '@/features/editor/service/documents';
import { DiffView } from '@/features/editor/ui/DiffView';
import { useGit } from '@/features/git/controller';
import { relative } from '@/platform/path';
import { historyEvents, listRevisions, putLabel, restoreRevision, revisionText } from './service';
import { listHunks, minimalEdit, normEol, revertHunk, selectionDiffers, type Hunk } from './selection';
import type { Revision } from './types';
import type { HistoryTarget } from './uiStore';
import './history.css';
import { Dropdown } from '@/ui/Select';

const EVENT_LABEL: Record<string, string> = { save: 'Saved', external: 'External change', before: 'Before operation', label: 'Label', delete: 'Deleted', auto: 'Auto snapshot', initial: 'Original' };
const fmtSize = (n: number): string => (n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1)} KB`);

async function currentText(path: string): Promise<string> {
  const doc = getDoc(path);
  if (doc) return doc.model.getValue();
  const fs = (await platformReady).fs;
  return decodeBytes(await fs.readBytes(path)).text;
}

/** Writes `text` into the open model (one undoable edit) or, for closed files, to disk with the file's own encoding. */
async function applyText(path: string, text: string): Promise<void> {
  const doc = getDoc(path);
  if (doc) {
    const cur = doc.model.getValue();
    const next = text.replace(/\n/g, doc.model.getEOL());
    const e = minimalEdit(cur, next);
    const a = doc.model.getPositionAt(e.start);
    const b = doc.model.getPositionAt(e.end);
    doc.model.pushStackElement();
    doc.model.pushEditOperations([], [{ range: { startLineNumber: a.lineNumber, startColumn: a.column, endLineNumber: b.lineNumber, endColumn: b.column }, text: e.text }], () => null);
    doc.model.pushStackElement();
    return;
  }
  const fs = (await platformReady).fs;
  const old = decodeBytes(await fs.readBytes(path));
  const crlf = old.text.includes('\r\n');
  await fs.writeBytes(path, encodeText(crlf ? text.replace(/\n/g, '\r\n') : text, old.encoding, old.bom).bytes, { atomic: true });
}

function gitHint(path: string): string | null {
  const g = useGit.getState();
  if (!g.root || !g.status) return null;
  const rel = relative(g.root, path);
  const c = g.status.changes.find((x) => x.path === rel);
  return c ? `Git: ${c.kind} (uncommitted)` : 'Git: no uncommitted changes';
}

export default function HistoryDialog({ target, onClose }: { target: HistoryTarget; onClose(): void }) {
  const { path, selection } = target;
  const [revs, setRevs] = useState<Revision[]>([]);
  const [shown, setShown] = useState<Revision[]>([]);
  const [selId, setSelId] = useState<string | null>(null);
  const [cmp, setCmp] = useState<'current' | 'previous'>('current');
  const [pair, setPair] = useState<{ left: string; right: string; leftLabel: string; rightLabel: string; cur: string } | null>(null);
  const [labelText, setLabelText] = useState('');
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => historyEvents.changed.event((p) => { if (!p || p === path) setTick((t) => t + 1); }), [path]);

  useEffect(() => {
    let dead = false;
    void (async () => {
      const list = await listRevisions(path);
      if (dead) return;
      setRevs(list);
      if (!selection) { setShown(list); return; }
      const cur = await currentText(path);
      const keep: Revision[] = [];
      let lastSlice: string | null = null;
      for (const r of list.slice(0, 80)) {
        if (r.deleted) continue;
        const t = await revisionText(path, r).catch(() => null);
        if (t === null || dead) continue;
        if (selectionDiffers(t, cur, selection.from, selection.to) && t !== lastSlice) keep.push(r);
        lastSlice = t;
      }
      if (!dead) setShown(keep);
    })();
    return () => { dead = true; };
  }, [path, selection, tick]);

  useEffect(() => { if (!selId || !shown.some((r) => r.id === selId)) setSelId(shown[0]?.id ?? null); }, [shown, selId]);

  const sel = useMemo(() => revs.find((r) => r.id === selId) ?? null, [revs, selId]);

  useEffect(() => {
    let dead = false;
    if (!sel) { setPair(null); return; }
    void (async () => {
      const cur = await currentText(path);
      const left = await revisionText(path, sel);
      let right = cur;
      let rightLabel = 'Current';
      if (cmp === 'previous') {
        const i = revs.findIndex((r) => r.id === sel.id);
        const prev = revs.slice(i + 1).find((r) => !r.deleted);
        right = left;
        rightLabel = new Date(sel.ts).toLocaleString();
        if (prev) return void (!dead && setPair({ left: await revisionText(path, prev), right, leftLabel: new Date(prev.ts).toLocaleString(), rightLabel, cur }));
        return void (!dead && setPair({ left: '', right, leftLabel: '(none)', rightLabel, cur }));
      }
      if (!dead) setPair({ left, right, leftLabel: `${new Date(sel.ts).toLocaleString()}${sel.label ? ` — ${sel.label}` : ''}`, rightLabel, cur });
    })();
    return () => { dead = true; };
  }, [sel, cmp, path, revs, tick]);

  const hunks: Hunk[] = useMemo(() => (pair && cmp === 'current' ? listHunks(normEol(pair.left), normEol(pair.cur)) : []), [pair, cmp]);

  const doRevert = useCallback(async () => {
    if (!sel) return;
    setBusy(true);
    try {
      if (getDocState(path)?.dirty && !window.confirm('The file has unsaved changes. Reverting replaces them (the current state is kept in history). Continue?')) return;
      await restoreRevision(path, sel);
      notify({ kind: 'success', title: 'Reverted', message: `${basename(path)} restored to ${new Date(sel.ts).toLocaleString()}.`, timeoutMs: 3000 });
    } catch (e) {
      notify({ kind: 'error', title: 'Revert failed', message: e instanceof Error ? e.message : String(e) });
    } finally { setBusy(false); }
  }, [sel, path]);

  const doHunk = async (h: Hunk): Promise<void> => {
    if (!pair) return;
    setBusy(true);
    try {
      await applyText(path, revertHunk(normEol(pair.cur), h));
      setTick((t) => t + 1);
    } finally { setBusy(false); }
  };

  const hint = gitHint(path);
  return (
    <Dialog open title={`${selection ? 'Selection ' : ''}Local History — ${basename(path)}`} onClose={onClose} width={1180} buttons={[{ id: 'close', label: 'Close', primary: true, onClick: onClose }]}>
      <div className="kk-hist">
        <div className="kk-hist-list" role="listbox" aria-label="Revisions">
          {shown.length === 0 && <div className="kk-hist-empty">{revs.length === 0 ? 'No history yet. Revisions are created when the file is saved or changed outside the editor.' : 'No revision changed the selected lines (best-effort comparison).'}</div>}
          {shown.map((r) => (
            <div key={r.id} className={`kk-hist-row${r.deleted ? ' deleted' : ''}`} role="option" aria-selected={r.id === selId} onClick={() => setSelId(r.id)}>
              <div>{r.label ? <b>{r.label}</b> : <span>{new Date(r.ts).toLocaleString()}</span>}</div>
              <div className="kk-hist-sub"><span>{r.label ? new Date(r.ts).toLocaleString() : EVENT_LABEL[r.event] ?? r.event}</span><span>{r.deleted ? 'deleted' : `${fmtSize(r.size)} · ${r.eol}`}</span></div>
            </div>
          ))}
        </div>
        <div className="kk-hist-main">
          <div className="kk-hist-bar">
            <button disabled={!sel || sel.deleted || busy} onClick={() => void doRevert()}>Revert to this revision</button>
            <button disabled={!sel || sel.deleted} onClick={() => sel && void revisionText(path, sel).then((t) => writeClipboard(t))}>Copy revision text</button>
            <input placeholder="Label…" value={labelText} onChange={(e) => setLabelText(e.target.value)} aria-label="Label" style={{ width: 150 }} />
            <button disabled={!labelText.trim()} onClick={() => { void putLabel(path, sel && !sel.deleted ? sel.id : null, labelText.trim()).then(() => setLabelText('')); }}>{sel ? 'Put Label on revision' : 'Put Label (now)'}</button>
            <button onClick={() => { void putLabel(path, null, labelText.trim() || `Checkpoint ${new Date().toLocaleTimeString()}`).then(() => setLabelText('')); }}>Checkpoint current</button>
            <Dropdown value={cmp} onChange={(e) => setCmp(e.target.value as 'current' | 'previous')} aria-label="Compare with">
              <option value="current">Compare with: current file</option>
              <option value="previous">Compare with: previous revision</option>
            </Dropdown>
          </div>
          <div className="kk-hist-diff">{pair ? <DiffView key={`${sel?.id}-${cmp}-${tick}`} left={{ label: pair.leftLabel, text: pair.left, path }} right={{ label: pair.rightLabel, text: pair.right, path }} sideBySide ignoreWhitespace={false} /> : <div className="kk-hist-empty">Select a revision.</div>}</div>
          <div className="kk-hist-hunks">
            {cmp === 'current' && hunks.length > 0 && <span className="kk-hist-note">Apply hunk (reverts that change in the current file):</span>}
            {hunks.slice(0, 40).map((h) => (
              <button key={h.header} disabled={busy} title={h.header} onClick={() => void doHunk(h)}>Line {h.newStart}: −{h.oldCount} +{h.newCount}</button>
            ))}
            {hunks.length > 40 && <span className="kk-hist-note">+{hunks.length - 40} more — revert the whole revision instead.</span>}
          </div>
          <div className="kk-hist-note">{[selection ? `Selection history (lines ${selection.from}–${selection.to}) is best-effort: it follows line positions through diffs, not moved code.` : null, hint].filter(Boolean).join('  ·  ')}</div>
        </div>
      </div>
    </Dialog>
  );
}
