import { useState } from 'react';
import { Dialog } from '@/ui/Dialog';
import { Input } from '@/ui/Input';
import { Button } from '@/ui/Button';
import { Checkbox } from '@/ui/Checkbox';
import { platform } from '@/app/services';
import { showDialog } from '../project/dialogs';
import { MACROS } from './macros';
import type { ExternalTool, OutputMode } from './model';
import './externalTools.css';
import { Dropdown } from '@/ui/Select';

const OUTPUT_LABELS: Record<OutputMode, string> = { output: 'Output window (Run tool window)', terminal: 'Terminal tab', hidden: 'Hidden (notify when finished)', detached: 'Detached GUI program' };

function Body({ initial, close }: { initial: ExternalTool; close(t?: ExternalTool): void }) {
  const [t, setT] = useState<ExternalTool>(initial);
  const set = <K extends keyof ExternalTool>(k: K, v: ExternalTool[K]): void => setT((x) => ({ ...x, [k]: v }));
  const invalid = !t.name.trim() || !t.program.trim();
  const browse = async (): Promise<void> => { const p = await platform().dialog.pickFile({ title: 'Program', filters: [{ name: 'Programs', extensions: ['exe', 'cmd', 'bat', 'com'] }] }); if (p) set('program', p); };
  return (
    <Dialog open title={initial.name === 'New Tool' ? 'Add External Tool' : 'Edit External Tool'} width={620} onClose={() => close()}
      buttons={[{ id: 'ok', label: 'OK', primary: true, disabled: invalid, onClick: () => close({ ...t, name: t.name.trim(), program: t.program.trim() }) }, { id: 'cancel', label: 'Cancel', onClick: () => close() }]}>
      <div className="kk-xt-form">
        <label>Name<Input value={t.name} onChange={(e) => set('name', e.target.value)} /></label>
        <label>Program<span className="kk-xt-inline"><Input value={t.program} dir="ltr" placeholder="C:/Tools/tool.exe or a name on PATH" onChange={(e) => set('program', e.target.value)} /><Button onClick={() => void browse()}>…</Button></span></label>
        <label>Arguments<Input value={t.args} dir="ltr" onChange={(e) => set('args', e.target.value)} /></label>
        <small>Split into arguments first; a macro value (even with spaces or Persian characters) always stays one argument. Use “quotes” to group literal text.</small>
        <label>Working directory<Input value={t.cwd} dir="ltr" onChange={(e) => set('cwd', e.target.value)} /></label>
        <label>Environment (NAME=value per line)<textarea className="input kk-xt-area" rows={2} dir="ltr" value={t.env} onChange={(e) => set('env', e.target.value)} /></label>
        <label>Output
          <Dropdown className="kk-xt-select" value={t.output} onChange={(e) => set('output', e.target.value as OutputMode)}>{(Object.keys(OUTPUT_LABELS) as OutputMode[]).map((o) => <option key={o} value={o}>{OUTPUT_LABELS[o]}</option>)}</Dropdown>
        </label>
        <label>Scope
          <Dropdown className="kk-xt-select" value={t.scope} onChange={(e) => set('scope', e.target.value as ExternalTool['scope'])}><option value="app">Application (all workspaces)</option><option value="workspace">This workspace only (asks for trust)</option></Dropdown>
        </label>
        <div className="kk-xt-checks">
          <Checkbox checked={t.saveAll} onChange={(v) => set('saveAll', v)} label="Save all files before run" />
          <Checkbox checked={t.reload} onChange={(v) => set('reload', v)} label="Reload open files after run" />
          <Checkbox checked={t.throughShell} onChange={(v) => set('throughShell', v)} label="Run through PowerShell (arguments are single-quoted literally)" />
          <Checkbox checked={t.inToolsMenu} onChange={(v) => set('inToolsMenu', v)} label="Show in Tools ▸ External Tools" />
          <Checkbox checked={t.inExplorerMenu} onChange={(v) => set('inExplorerMenu', v)} label="Show in Explorer context menu" />
          <Checkbox checked={t.inEditorMenu} onChange={(v) => set('inEditorMenu', v)} label="Show in editor context menu" />
        </div>
        <details><summary>Macros</summary><ul className="kk-xt-macros">{MACROS.map((m) => <li key={m.name}><code>{m.name}</code> {m.description}</li>)}</ul></details>
      </div>
    </Dialog>
  );
}

export const editTool = (initial: ExternalTool): Promise<ExternalTool | undefined> => showDialog<ExternalTool>((close) => <Body initial={initial} close={close} />);
