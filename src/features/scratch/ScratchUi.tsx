import { useEffect, useRef } from 'react';
import { platform } from '@/app/services';
import { Dialog } from '@/ui/Dialog';
import { Button } from '@/ui/Button';
import { notify } from '@/state/notifications.store';
import { EditorService } from '@/features/editor/service/EditorService';
import { showDialog } from '../project/dialogs';
import { KINDS, HEADER_SNIPPET, kindInfo, kindOfName, type ScratchKind } from './kinds';
import { consoleLines, runScratch, stopScratch, useScratchConsole } from './runner';
import { createScratch, isScratchPath, promoteScratch, scratchRootSync } from './store';
import './scratch.css';

/** Kind picker for File ▸ New ▸ Scratch File. */
export function pickScratchKind(): Promise<ScratchKind | undefined> {
  return showDialog<ScratchKind>((close) => (
    <Dialog open title="New Scratch File" width={360} onClose={() => close()} buttons={[{ id: 'c', label: 'Cancel', onClick: () => close() }]}>
      <div className="kk-sc-kinds">{KINDS.map((k) => <button key={k.kind} className="kk-sc-kind" onClick={() => close(k.kind)}>{k.label}<small>.{k.ext}</small></button>)}</div>
    </Dialog>
  ));
}

export async function newScratchFlow(kind?: ScratchKind): Promise<void> {
  const k = kind ?? (await pickScratchKind());
  if (!k) return;
  const path = await createScratch(k);
  await EditorService.openFile(path);
}

export async function insertHeader(path: string): Promise<void> {
  const ed = EditorService.activeEditor;
  const m = ed?.getModel();
  if (!ed || !m || EditorService.activePath !== path) return void notify({ kind: 'info', title: 'Open the scratch in the editor first', timeoutMs: 2500 });
  ed.executeEdits('scratch-header', [{ range: { startLineNumber: 1, startColumn: 1, endLineNumber: 1, endColumn: 1 }, text: HEADER_SNIPPET }]);
}

export async function promoteFlow(path: string): Promise<void> {
  const dir = await platform().dialog.pickFolder({ title: 'Promote scratch into project folder…' });
  if (!dir) return;
  try {
    const dest = await promoteScratch(path, dir);
    await EditorService.openFile(dest);
    notify({ kind: 'success', title: 'Scratch promoted', message: dest, timeoutMs: 3500 });
  } catch (e) { notify({ kind: 'error', title: 'Promote failed', message: e instanceof Error ? e.message : String(e) }); }
}

/** Bar above scratch documents. */
export function ScratchBar({ path }: { path: string }) {
  const st = useScratchConsole((s) => (s.path === path ? s.state : 'idle'));
  if (!scratchRootSync() || !isScratchPath(path)) return null;
  const kind = kindOfName(path);
  const runnable = kindInfo(kind).runnable;
  return (
    <div className="kk-banner info kk-sc-bar" role="toolbar" aria-label="Scratch file">
      <span>Scratch file · {kindInfo(kind).label}{runnable && st !== 'idle' ? ` · ${st}` : ''}</span>
      {runnable && (st === 'running' ? <button onClick={() => void stopScratch()}>■ Stop</button> : <button onClick={() => void runScratch(path)}>▶ Run Scratch</button>)}
      {runnable && <button onClick={() => void insertHeader(path)}>Insert header</button>}
      <button onClick={() => void promoteFlow(path)}>Promote…</button>
    </div>
  );
}

/** Bottom tool window: last output of the most recent scratch run + parsed diagnostics. */
export default function ScratchConsole() {
  const s = useScratchConsole();
  const ref = useRef<HTMLPreElement>(null);
  useEffect(() => { const el = ref.current; if (el) el.scrollTop = el.scrollHeight; }, [s.version]);
  const lines = consoleLines();
  return (
    <div className="kk-sc-console">
      <div className="kk-sc-head">
        <b>{s.path ? s.path.split('/').pop() : 'No scratch has been run yet'}</b>
        <span>{s.state}{s.strategy ? ` · strategy ${s.strategy}` : ''}{s.exitCode !== undefined && s.exitCode !== null ? ` · exit ${s.exitCode}` : ''}</span>
        <span className="kk-sc-spacer" />
        {s.path && s.state !== 'running' && <Button onClick={() => void runScratch(s.path as string)}>▶ Run again</Button>}
        {s.state === 'running' && <Button onClick={() => void stopScratch()}>■ Stop</Button>}
      </div>
      {s.diagnostics.length > 0 && (
        <ul className="kk-sc-diags">
          {s.diagnostics.slice(0, 50).map((d, i) => (
            <li key={i} className={d.severity} onClick={() => s.path && d.line && void EditorService.openFile(s.path, { line: d.line, column: d.column })}>
              <code>{d.code}</code> {d.message}{d.line ? ` (${d.line}${d.column ? `,${d.column}` : ''})` : ''}
            </li>
          ))}
        </ul>
      )}
      <pre ref={ref} className="kk-sc-out" dir="auto">{lines.join('\n')}</pre>
    </div>
  );
}
