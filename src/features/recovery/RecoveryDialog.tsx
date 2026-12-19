import { useState } from 'react';
import { notify } from '@/state/notifications.store';
import { Dialog } from '@/ui/Dialog';
import { basename } from '@/platform/path';
import { DiffView } from '@/features/editor/ui/DiffView';
import '@/features/history/history.css';
import { discardItems, recoverItems } from './recoveryService';
import type { RecoveryItem } from './types';

/** “Recover unsaved changes?” — list of journaled buffers with a diff against the file on disk. */
export default function RecoveryDialog({ items, onClose }: { items: RecoveryItem[]; onClose(): void }) {
  const [checked, setChecked] = useState<Set<string>>(() => new Set(items.map((i) => i.id)));
  const [focus, setFocus] = useState<string>(items[0]?.id ?? '');
  const [busy, setBusy] = useState(false);
  const cur = items.find((i) => i.id === focus) ?? items[0];
  const toggle = (id: string): void => setChecked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const recover = async (list: RecoveryItem[]): Promise<void> => {
    setBusy(true);
    const n = await recoverItems(list);
    notify({ kind: 'success', title: 'Unsaved changes recovered', message: `${n} file${n === 1 ? '' : 's'} opened as modified tabs. Review and save them.`, timeoutMs: 5000 });
    onClose();
  };
  const discard = async (): Promise<void> => {
    setBusy(true);
    await discardItems(items);
    onClose();
  };
  const sel = items.filter((i) => checked.has(i.id));
  return (
    <Dialog
      open title="Recover unsaved changes?" onClose={onClose} width={1100}
      buttons={[
        { id: 'discard', label: 'Discard All', disabled: busy, onClick: () => void discard() },
        { id: 'later', label: 'Decide Later', disabled: busy, onClick: onClose },
        { id: 'sel', label: `Recover Selected (${sel.length})`, disabled: busy || sel.length === 0, onClick: () => void recover(sel) },
        { id: 'all', label: 'Recover All', primary: true, disabled: busy, onClick: () => void recover(items) },
      ]}
    >
      <p className="kk-hist-note" style={{ margin: '0 0 6px' }}>Kekenik Code did not exit normally last time (or you postponed this decision). These files had unsaved changes that were journaled. Left = file on disk, right = recovered text.</p>
      <div className="kk-hist">
        <div className="kk-hist-list" role="listbox" aria-label="Recoverable files">
          {items.map((i) => (
            <div key={i.id} className="kk-rec-row" role="option" aria-selected={i.id === cur?.id} onClick={() => setFocus(i.id)}>
              <input type="checkbox" checked={checked.has(i.id)} onChange={() => toggle(i.id)} onClick={(e) => e.stopPropagation()} aria-label={`Recover ${basename(i.entry.path)}`} />
              <span className="grow" title={i.entry.path}>{basename(i.entry.path)}<br /><span className="kk-hist-note">{new Date(i.entry.savedAt).toLocaleString()}{!i.exists ? ' · file deleted' : i.diskChanged ? ' · changed on disk since' : ''}</span></span>
            </div>
          ))}
        </div>
        <div className="kk-hist-main">
          <div className="kk-hist-diff">{cur && <DiffView key={cur.id} left={{ label: cur.exists ? 'On disk' : '(file no longer exists)', text: cur.diskText ?? '', path: cur.entry.path }} right={{ label: 'Recovered (unsaved)', text: cur.entry.text, path: cur.entry.path }} sideBySide ignoreWhitespace={false} />}</div>
        </div>
      </div>
    </Dialog>
  );
}
