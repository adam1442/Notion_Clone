import { useEffect, useMemo, useState } from 'react';
import { platform } from '@/app/services';
import { decodeBytes } from '@/features/editor/io/encoding';
import { showDialog } from '@/features/project/dialogs';
import { join } from '@/platform/path';
import { notify } from '@/state/notifications.store';
import { Dialog } from '@/ui/Dialog';
import { currentRoot, getService } from '../controller';
import { buildHunkPatch, listHunks, type Hunk } from '../hunks';
import { runOp } from '../ops';

interface Loaded { base: string; work: string }

function HunkBody({ root, path, close }: { root: string; path: string; close(): void }) {
  const [data, setData] = useState<Loaded | null | 'error'>(null);
  const [picked, setPicked] = useState<ReadonlySet<number>>(new Set());
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const [b, w] = await Promise.all([getService().readFile(root, ':', path), platform().fs.readBytes(join(root, path))]);
        if (live) setData({ base: b ? decodeBytes(b).text : '', work: decodeBytes(w).text });
      } catch {
        if (live) setData('error');
      }
    })();
    return () => { live = false; };
  }, [root, path]);
  const hunks: Hunk[] = useMemo(() => (data && data !== 'error' ? listHunks(data.base, data.work) : []), [data]);
  useEffect(() => setPicked(new Set(hunks.map((_, i) => i))), [hunks]);
  const toggle = (i: number): void => setPicked((s) => { const n = new Set(s); if (n.has(i)) n.delete(i); else n.add(i); return n; });
  const stage = async (): Promise<void> => {
    if (!data || data === 'error') return;
    const patch = buildHunkPatch(path, data.base, data.work, hunks, picked);
    if (!patch) return;
    close();
    await runOp({ t: 'applyPatch', patch, cached: true }, { label: 'Stage Hunks', success: `${picked.size} of ${hunks.length} hunk${hunks.length === 1 ? '' : 's'} of ${path} staged` });
  };
  const note = data === null ? 'Loading…' : data === 'error' ? 'Cannot read this file as text.' : hunks.length === 0 ? 'No unstaged changes in this file.' : '';
  return (
    <Dialog open title={`Stage Hunks — ${path}`} width={720} onClose={close} buttons={[
      { id: 'cancel', label: 'Cancel', onClick: close },
      { id: 'ok', label: `Stage ${picked.size} Hunk${picked.size === 1 ? '' : 's'}`, primary: true, disabled: picked.size === 0, onClick: () => void stage() },
    ]}>
      {note && <div className="git-field"><span>{note}</span></div>}
      <div className="git-hunk-list">
        {hunks.map((h, i) => (
          <div key={h.header + String(i)} className="git-hunk">
            <label className="git-hunk-head">
              <input type="checkbox" className="git-check" checked={picked.has(i)} onChange={() => toggle(i)} aria-label={`Stage hunk ${i + 1}`} />
              <span>Hunk {i + 1} of {hunks.length}</span><span>{h.header.replace(/^(@@.*?@@).*$/, '$1')}</span>
            </label>
            <pre dir="auto">{h.lines.map((l, k) => <span key={k} className={l[0] === '+' ? 'hl-add' : l[0] === '-' ? 'hl-del' : undefined}>{l || ' '}</span>)}</pre>
          </div>
        ))}
      </div>
    </Dialog>
  );
}

export function showHunkStageDialog(path: string): void {
  const root = currentRoot();
  if (!root) { notify({ kind: 'info', title: 'No Git repository', message: 'Create or open a repository first.' }); return; }
  void showDialog<void>((close) => <HunkBody root={root} path={path} close={() => close()} />);
}
