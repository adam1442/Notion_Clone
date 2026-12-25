import { useEffect, useMemo, useState } from 'react';
import { create } from 'zustand';
import { Dialog } from '@/ui/Dialog';
import { IconButton } from '@/ui/IconButton';
import { Input } from '@/ui/Input';
import { Select } from '@/ui/Select';
import { showMenuBelow } from '@/ui/menuStore';
import { useProjects } from '@/features/project/projectStore';
import { DotnetService, useDotnetInfo } from '../dotnet/service';
import { allConfigs, describeConfig, newConfigId, useRunConfigs, type RunConfig, type RunConfigType } from './configStore';
import '../dotnet/tools.css';

export const useConfigDialog = create<{ open: boolean; selectId?: string; show(id?: string): void; hide(): void }>((set) => ({
  open: false,
  show: (selectId) => set({ open: true, selectId }),
  hide: () => set({ open: false }),
}));

const TYPE_LABEL: Record<RunConfigType, string> = { 'dotnet-project': '.NET Project', 'launch-profile': 'Launch Profile', 'dotnet-exe': '.NET Executable', compound: 'Compound', 'dotnet-tests': '.NET Tests' };

export function validate(c: RunConfig, all: readonly RunConfig[]): string | undefined {
  if (!c.name.trim()) return 'Name must not be empty.';
  if (all.some((o) => o.id !== c.id && o.name.trim().toLowerCase() === c.name.trim().toLowerCase())) return `A configuration named “${c.name}” already exists.`;
  if ((c.type === 'dotnet-project' || (c.type === 'launch-profile' && !c.exePath)) && !c.projectPath) return 'Select a project.';
  if (c.type === 'launch-profile' && !c.exePath && !c.launchProfile) return 'Select a launch profile.';
  if (c.type === 'dotnet-tests' && c.projectPath && !c.projectPath.trim()) return 'Select a test project.';
  if (c.type === 'dotnet-exe' && !c.exePath?.trim()) return 'Executable path must not be empty.';
  if (c.type === 'compound' && !(c.children?.length)) return 'Select at least one configuration to start.';
  return undefined;
}

function Form({ c, onChange, all }: { c: RunConfig; onChange(p: Partial<RunConfig>): void; all: readonly RunConfig[] }) {
  const models = useProjects((s) => s.models);
  const refs = useProjects((s) => s.refs);
  const tfms = useDotnetInfo((s) => s.info.tfms);
  useEffect(() => void DotnetService.info(), []);
  const projects = useMemo(() => refs.map((r) => ({ value: r.path, label: r.name })), [refs]);
  const model = Object.values(models).find((m) => m.path === c.projectPath);
  const fwOptions = useMemo(() => [{ value: '', label: '(default)' }, ...Array.from(new Set([...(model?.targetFrameworks ?? []), ...tfms])).map((t) => ({ value: t, label: t }))], [model, tfms]);
  const profiles = useMemo(() => [{ value: '', label: '(none)' }, ...(model?.launchProfiles ?? []).map((p) => ({ value: p.name, label: p.name }))], [model]);
  const err = validate(c, all);
  const isProj = c.type === 'dotnet-project' || c.type === 'dotnet-tests' || (c.type === 'launch-profile' && !c.exePath);
  return (
    <div className="kc-form">
      <label htmlFor="cfg-name">Name</label>
      <Input id="cfg-name" value={c.name} invalid={!c.name.trim()} onChange={(e) => onChange({ name: e.target.value })} />
      <label>Type</label>
      <span className="kc-muted">{TYPE_LABEL[c.type]}{c.auto ? ' · created automatically' : ''}</span>
      {c.disabledReason && <span className="kc-error-text">{c.disabledReason}</span>}
      {isProj && (
        <>
          <label>Project</label>
          <Select options={[{ value: '', label: '(select)' }, ...projects]} value={c.projectPath ?? ''} onChange={(v) => onChange({ projectPath: v || undefined, launchProfile: undefined })} />
          <label>Framework</label>
          <Select options={fwOptions} value={c.framework ?? ''} onChange={(v) => onChange({ framework: v || undefined })} />
          <label>Configuration</label>
          <Select options={['Debug', 'Release'].map((v) => ({ value: v, label: v }))} value={c.configuration ?? 'Debug'} onChange={(v) => onChange({ configuration: v })} />
          <label>Launch profile</label>
          <Select options={profiles} value={c.launchProfile ?? ''} onChange={(v) => onChange({ launchProfile: v || undefined, noLaunchProfile: v ? undefined : true })} />
          <span className="kc-hint">Without a launch profile the app starts with <code>--no-launch-profile</code>.</span>
          <label>Build before run</label>
          <Select options={[{ value: 'default', label: 'Default (from settings)' }, { value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }]} value={c.buildBeforeRun === undefined ? 'default' : c.buildBeforeRun ? 'yes' : 'no'} onChange={(v) => onChange({ buildBeforeRun: v === 'default' ? undefined : v === 'yes' })} />
        </>
      )}
      {(c.type === 'dotnet-exe' || (c.type === 'launch-profile' && c.exePath)) && (
        <>
          <label>Exe path</label>
          <Input value={c.exePath ?? ''} invalid={!c.exePath?.trim()} onChange={(e) => onChange({ exePath: e.target.value })} placeholder="C:/path/to/app.exe" />
        </>
      )}
      {c.type !== 'compound' ? (
        <>
          <label>{c.type === 'dotnet-tests' ? 'Test filter (--filter, empty = all)' : 'Program arguments'}</label>
          <Input value={c.args ?? ''} onChange={(e) => onChange({ args: e.target.value })} placeholder='--flag "value with spaces"' />
          <label>Working directory</label>
          <Input value={c.cwd ?? ''} onChange={(e) => onChange({ cwd: e.target.value })} placeholder="(project directory)" />
          <label>Application URLs</label>
          <Input value={c.urls ?? ''} onChange={(e) => onChange({ urls: e.target.value })} placeholder="http://localhost:5000" />
          <label style={{ alignSelf: 'start', paddingTop: 6 }}>Environment</label>
          <textarea className="input" rows={4} value={c.env ?? ''} onChange={(e) => onChange({ env: e.target.value })} placeholder="NAME=value (one per line)" spellCheck={false} />
        </>
      ) : (
        <>
          <label style={{ alignSelf: 'start' }}>Run together</label>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {all.filter((o) => o.id !== c.id && o.type !== 'compound' && !o.disabledReason).map((o) => (
              <label key={o.id} style={{ color: 'var(--text)', display: 'flex', gap: 6 }}>
                <input type="checkbox" checked={c.children?.includes(o.id) ?? false} onChange={(e) => onChange({ children: e.target.checked ? [...(c.children ?? []), o.id] : (c.children ?? []).filter((x) => x !== o.id) })} />
                {o.name}
              </label>
            ))}
          </div>
        </>
      )}
      {c.type !== 'compound' && c.type !== 'dotnet-tests' && (
        <>
          <label>Run window</label>
          <label style={{ color: 'var(--text)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <input type="checkbox" checked={c.openRunWindow !== false} onChange={(e) => onChange({ openRunWindow: e.target.checked ? undefined : false })} />
            Open the Run window when this configuration starts
          </label>
        </>
      )}
      {err && <span className="kc-error-text">{err}</span>}
    </div>
  );
}

export function EditConfigsDialog() {
  const { open, selectId, hide } = useConfigDialog();
  const [draft, setDraft] = useState<RunConfig[]>([]);
  const [sel, setSel] = useState<string | undefined>();
  useEffect(() => {
    if (!open) return;
    const all = allConfigs().map((c) => ({ ...c }));
    setDraft(all);
    setSel(selectId ?? useRunConfigs.getState().selectedId ?? all[0]?.id);
  }, [open, selectId]);

  const current = draft.find((c) => c.id === sel);
  const errors = draft.filter((c) => !c.disabledReason).map((c) => validate(c, draft)).filter(Boolean);
  const patch = (p: Partial<RunConfig>): void => setDraft((d) => d.map((c) => (c.id === sel ? { ...c, ...p } : c)));

  const add = (type: RunConfigType): void => {
    const c: RunConfig = { id: newConfigId(), name: `Unnamed ${TYPE_LABEL[type]}`, type, configuration: 'Debug', children: type === 'compound' ? [] : undefined };
    setDraft((d) => [...d, c]);
    setSel(c.id);
  };
  const apply = (): void => {
    const auto = useRunConfigs.getState().auto;
    const keep = draft.filter((c) => {
      if (!c.auto) return true;
      const orig = auto.find((a) => a.id === c.id);
      return JSON.stringify(orig) !== JSON.stringify(c);
    });
    useRunConfigs.getState().setUser(keep);
    useRunConfigs.getState().select(sel && draft.find((c) => c.id === sel && !c.disabledReason) ? sel : useRunConfigs.getState().selectedId);
  };

  return (
    <Dialog
      open={open}
      title="Run/Debug Configurations"
      onClose={hide}
      width={820}
      buttons={[
        { id: 'cancel', label: 'Cancel', onClick: hide },
        { id: 'apply', label: 'Apply', disabled: errors.length > 0, onClick: apply },
        { id: 'ok', label: 'OK', primary: true, disabled: errors.length > 0, onClick: () => { apply(); hide(); } },
      ]}
    >
      <div className="kc-split">
        <div className="kc-split-left">
          <div className="kc-toolbar">
            <IconButton icon="plus" title="Add New Configuration" size="sm" onClick={(e) => showMenuBelow(e.currentTarget, (['dotnet-project', 'dotnet-exe', 'dotnet-tests', 'compound'] as RunConfigType[]).map((t) => ({ id: t, label: TYPE_LABEL[t], run: () => add(t) })))} />
            <IconButton icon="minus" title="Remove Configuration" size="sm" disabled={!current || current.auto} onClick={() => { setDraft((d) => d.filter((c) => c.id !== sel)); setSel(undefined); }} />
            <IconButton icon="copy" title="Copy Configuration" size="sm" disabled={!current} onClick={() => { if (!current) return; const c = { ...current, id: newConfigId(), name: `${current.name} (copy)`, auto: undefined, disabledReason: undefined }; setDraft((d) => [...d, c]); setSel(c.id); }} />
          </div>
          <div style={{ overflow: 'auto', flex: 1 }}>
            {draft.map((c) => (
              <div key={c.id} className="kc-cfg-item" data-active={c.id === sel} data-disabled={!!c.disabledReason} onClick={() => setSel(c.id)} data-tooltip={describeConfig(c)}>
                <span>{c.name}</span>
              </div>
            ))}
            {draft.length === 0 && <div className="kc-empty">No configurations. Click + to add one.</div>}
          </div>
        </div>
        <div className="kc-split-right">{current ? <Form c={current} onChange={patch} all={draft} /> : <div className="kc-empty">Select a configuration</div>}</div>
      </div>
    </Dialog>
  );
}
