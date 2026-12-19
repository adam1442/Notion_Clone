import { useEffect, useRef, useState } from 'react';
import { Dialog } from '@/ui/Dialog';
import { Input } from '@/ui/Input';
import { FileIcon } from '@/ui/icons/FileIcon';
import { notify } from '@/state/notifications.store';
import { basename } from '@/platform/path';
import { showDialog } from '../project/dialogs';
import { createFromTemplate, nameCollisions, validateNewName } from '../project/newItem';
import type { TemplateDef } from '../project/templates/types';
import type { ProjectModel } from '../project/types';
import type { SymbolId } from '@/ui/icons/sprite';
import { refactorSummary, type RefactorFlags, type RefactorPlan } from './refactor';

function NewItemBody({ def, dir, close }: { def: TemplateDef; dir: string; close: (v?: boolean) => void }) {
  const [name, setName] = useState(def.fileNameDefault);
  const [opts, setOpts] = useState<Record<string, boolean>>(() => Object.fromEntries((def.options ?? []).map((o) => [o.id, o.default])));
  const [clash, setClash] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const check = validateNewName(name, def);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.select(), []);
  useEffect(() => {
    if (check.error !== undefined) { setClash(undefined); return; }
    const t = setTimeout(() => void nameCollisions({ template: def, targetDir: dir, name, options: opts }).then(setClash).catch(() => setClash(undefined)), 120);
    return () => clearTimeout(t);
  }, [name, opts, def, dir, check.error]);
  const error = check.error !== undefined ? check.error : clash;
  const submit = (): void => {
    if (error !== undefined || busy) return;
    setBusy(true);
    createFromTemplate({ template: def, targetDir: dir, name, options: opts })
      .then(() => close(true))
      .catch((e: unknown) => { notify({ kind: 'error', title: `Cannot create ${def.title}`, message: e instanceof Error ? e.message : String(e) }); setBusy(false); });
  };
  return (
    <Dialog open title={`New ${def.title}`} width={440} onClose={() => close(false)} buttons={[{ id: 'c', label: 'Cancel', onClick: () => close(false) }, { id: 'ok', label: 'Create', primary: true, disabled: error !== undefined || busy, onClick: submit }]}>
      <div className="kk-newitem">
        <FileIcon symbol={def.icon as SymbolId} size={18} />
        <Input ref={ref} value={name} invalid={!!error} onChange={(e) => setName(e.target.value)} placeholder={def.nameKind === 'folder' ? 'Folder' : def.anyExtension ? 'Name.extension' : 'Sub/Folder/Name'} aria-label="Name" dir="auto" />
      </div>
      <div className="kk-hint" data-kind={error ? 'error' : check.warning ? 'warn' : undefined}>
        {error || check.warning || (def.description ?? (def.nameKind === 'folder' ? 'Use Sub/Folder to create nested folders.' : 'Use Sub/Folder/Name to create the file in sub-folders.'))}
      </div>
      {(def.options ?? []).map((o) => (
        <label key={o.id} className="kk-check"><input type="checkbox" checked={!!opts[o.id]} onChange={(e) => setOpts({ ...opts, [o.id]: e.target.checked })} /> {o.label}</label>
      ))}
    </Dialog>
  );
}

export const showNewItem = (def: TemplateDef, dir: string): Promise<boolean | undefined> => showDialog<boolean>((close) => <NewItemBody def={def} dir={dir} close={close} />);

function PromptBody({ o, close }: { o: { title: string; label: string; initial?: string; ok?: string }; close: (v?: string) => void }) {
  const [v, setV] = useState(o.initial ?? '');
  return (
    <Dialog open title={o.title} width={420} onClose={() => close(undefined)} buttons={[{ id: 'c', label: 'Cancel', onClick: () => close(undefined) }, { id: 'ok', label: o.ok ?? 'OK', primary: true, onClick: () => close(v) }]}>
      <div className="kk-dialog-text">{o.label}</div>
      <Input value={v} onChange={(e) => setV(e.target.value)} dir="auto" aria-label={o.label} />
    </Dialog>
  );
}
export const promptDialog = (o: { title: string; label: string; initial?: string; ok?: string }): Promise<string | undefined> => showDialog<string>((close) => <PromptBody o={o} close={close} />);

function RefactorBody({ plan, from, to, close }: { plan: RefactorPlan; from: string; to: string; close: (v?: RefactorFlags | 'skip') => void }) {
  const [f, setF] = useState<RefactorFlags>({ type: !!plan.typeRename, ownNs: true, usings: true });
  const lines = refactorSummary(plan);
  const box = (k: keyof RefactorFlags, label: string, show: boolean) => show && (
    <label className="kk-check"><input type="checkbox" checked={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.checked })} /> {label}</label>
  );
  return (
    <Dialog open title="Adjust namespaces / rename type" width={560} onClose={() => close(undefined)} buttons={[
      { id: 'c', label: 'Cancel', onClick: () => close(undefined) },
      { id: 'skip', label: 'Just Move', onClick: () => close('skip') },
      { id: 'ok', label: 'Apply Changes', primary: true, onClick: () => close(f) },
    ]}>
      <div className="kk-dialog-text">{basename(from)} → {basename(to)}. Best-effort and text-based; review the preview. You can undo from the notification.</div>
      {box('type', `Rename type ${plan.typeRename?.from} → ${plan.typeRename?.to} (${plan.lspReady ? 'via language server, text fallback' : 'text-based whole-word replace'})`, !!plan.typeRename)}
      {box('ownNs', `Update namespace declarations of moved files (${plan.nsPairs.map((p) => `${p.from} → ${p.to}`).join('; ')})`, plan.nsPairs.length > 0)}
      {box('usings', 'Update using directives and qualified references across the workspace', plan.nsPairs.length > 0)}
      <div className="kk-preview" role="list" aria-label="Files that will change">
        {lines.slice(0, 200).map((l, i) => <div key={i} role="listitem">{l}</div>)}
        {lines.length > 200 && <div className="kk-dim">… {lines.length - 200} more files</div>}
        {lines.length === 0 && <div className="kk-dim">No other files reference this.</div>}
      </div>
      <div className="kk-dim">{plan.scanned} files scanned.</div>
    </Dialog>
  );
}
export const showRefactor = (plan: RefactorPlan, from: string, to: string): Promise<RefactorFlags | 'skip' | undefined> => showDialog<RefactorFlags | 'skip'>((close) => <RefactorBody plan={plan} from={from} to={to} close={close} />);

function DiffBody({ title, intro, removed, close }: { title: string; intro: string; removed: string[]; close: (v?: boolean) => void }) {
  return (
    <Dialog open title={title} width={600} onClose={() => close(false)} buttons={[{ id: 'c', label: 'Cancel', onClick: () => close(false) }, { id: 'ok', label: 'Apply', primary: true, onClick: () => close(true) }]}>
      <div className="kk-dialog-text">{intro}</div>
      <pre className="kk-diff">{removed.map((l, i) => <div key={i} className="kk-diff-del">- {l}</div>)}</pre>
    </Dialog>
  );
}
export const showDiffPreview = (o: { title: string; intro: string; removed: string[] }): Promise<boolean | undefined> => showDialog<boolean>((close) => <DiffBody {...o} close={close} />);

function PropsBody({ m, close }: { m: ProjectModel; close: () => void }) {
  const row = (k: string, v: string | undefined) => v !== undefined && v !== '' && <div className="kk-prop"><span className="kk-dim">{k}</span><span>{v}</span></div>;
  return (
    <Dialog open title={`Properties — ${m.name}`} width={560} onClose={close} buttons={[{ id: 'ok', label: 'Close', primary: true, onClick: close }]}>
      <div className="kk-props">
        {row('Project file', m.path)}
        {row('Kind', m.kind)}
        {row('Language', m.language)}
        {row('Style', m.style === 'sdk' ? `SDK-style${m.sdk ? ` (${m.sdk})` : ''}` : 'Legacy (non-SDK)')}
        {row('Target frameworks', m.targetFrameworks.join(', '))}
        {row('Root namespace', m.rootNamespace)}
        {row('Assembly name', m.assemblyName)}
        {row('LangVersion', m.langVersion)}
        {row('Nullable / ImplicitUsings', `${m.nullable ? 'enable' : 'disabled'} / ${m.implicitUsings ? 'enable' : 'disabled'}`)}
        {row('Framework references', m.frameworkRefs.join(', '))}
        {row('Project references', m.projectRefs.map((p) => basename(p)).join(', '))}
        {row('Launch profiles', m.launchProfiles?.map((p) => p.name).join(', '))}
        {m.error && <div className="kk-hint" data-kind="error">{m.error}</div>}
        <div className="kk-props-title">Packages ({m.packageRefs.length})</div>
        <div className="kk-preview">
          {m.packageRefs.map((p) => <div key={p.id}>{p.id} <span className="kk-dim">{p.version ?? '—'}{p.source === 'cpm' ? ' (central)' : ''}</span></div>)}
          {m.packageRefs.length === 0 && <div className="kk-dim">None</div>}
        </div>
      </div>
    </Dialog>
  );
}
export const showProjectProperties = (m: ProjectModel): Promise<void | undefined> => showDialog<void>((close) => <PropsBody m={m} close={() => close()} />);
