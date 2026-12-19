import { useEffect } from 'react';
import { platform } from '@/app/services';
import { Button } from '@/ui/Button';
import { menuSeparator, showContextMenu } from '@/ui/menuStore';
import { EditorService } from '@/features/editor/service/EditorService';
import { confirmBox } from '@/features/resx/resxDialogs';
import { promptDialog } from '@/features/explorer/dialogsUi';
import { kindInfo } from './kinds';
import { runScratch } from './runner';
import { deleteScratch, refreshScratches, renameScratch, useScratches, type ScratchItem } from './store';
import { newScratchFlow, promoteFlow } from './ScratchUi';
import './scratch.css';

/** Explorer view “Scratches”. */
export default function ScratchPanel() {
  const { items, loaded } = useScratches();
  useEffect(() => { void refreshScratches(); }, []);
  const open = (i: ScratchItem): void => void EditorService.openFile(i.path);
  const menu = (e: React.MouseEvent, i: ScratchItem): void => showContextMenu(e, [
    { id: 'open', label: 'Open', run: () => open(i) },
    ...(kindInfo(i.kind).runnable ? [{ id: 'run', label: 'Run Scratch', run: () => void (async () => { await EditorService.openFile(i.path); await runScratch(i.path); })() }] : []),
    menuSeparator('s1'),
    { id: 'rename', label: 'Rename…', run: () => void (async () => { const n = await promptDialog({ title: 'Rename Scratch', label: 'New Name', initial: i.name, ok: 'Rename' }); if (n && n !== i.name) await renameScratch(i.path, n.trim()); })() },
    { id: 'promote', label: 'Promote to Project File…', run: () => void promoteFlow(i.path) },
    { id: 'reveal', label: 'Reveal in File Manager', run: () => void platform().system.revealInOsExplorer(i.path) },
    menuSeparator('s2'),
    { id: 'del', label: 'Delete', danger: true, run: () => void (async () => { if (await confirmBox('Delete scratch?', `${i.name} will be permanently deleted.`, 'Delete')) await deleteScratch(i.path); })() },
  ]);
  return (
    <div className="kk-sc-panel">
      <div className="kk-sc-head"><Button onClick={() => void newScratchFlow()}>New Scratch…</Button><Button onClick={() => void refreshScratches()}>Refresh</Button></div>
      <div className="kk-sc-list" role="list">
        {items.map((i) => (
          <div key={i.path} role="listitem" className="kk-sc-row" tabIndex={0} onDoubleClick={() => open(i)} onKeyDown={(e) => { if (e.key === 'Enter') open(i); }} onContextMenu={(e) => menu(e, i)} title={i.path}>
            <span className="kk-sc-name">{i.name}</span>
            <small>{kindInfo(i.kind).label}{i.lastRun ? ` · ${i.lastRun.code === 0 ? 'ok' : `exit ${i.lastRun.code ?? '?'}`} · ${(i.lastRun.ms / 1000).toFixed(1)}s · ${i.lastRun.strategy}` : ''}</small>
          </div>
        ))}
        {loaded && !items.length && <div className="kk-sc-empty">No scratch files. Create one with File ▸ New ▸ Scratch File (Ctrl+Alt+Shift+Insert).</div>}
      </div>
    </div>
  );
}
