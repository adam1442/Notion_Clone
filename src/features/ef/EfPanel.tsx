import { useEffect, useMemo, type MouseEvent as ReactMouseEvent, type ReactElement } from 'react';
import { Button } from '@/ui/Button';
import { Checkbox } from '@/ui/Checkbox';
import { IconButton } from '@/ui/IconButton';
import { Select } from '@/ui/Select';
import { chooseDialog } from '@/features/project/dialogs';
import { modelByPath } from '@/features/project/pickProject';
import { useProjects } from '@/features/project/projectStore';
import { openSettings } from '@/features/settings/dialogStore';
import { setSetting } from '@/features/settings/api';
import { writeClipboard } from '@/ui/clipboard';
import { menuSeparator, showContextMenu } from '@/ui/menuStore';
import { ef } from './commands';
import { efProjects, hasDesignPackage, startupCandidates } from './detect';
import type { EfFixId } from './guidance';
import { EF_PROVIDERS, showAddMigrationDialog, showScaffoldDialog, showScriptDialog, showUpdateDialog } from './dialogs';
import EfLog from './EfLog';
import { addDesignPackage, addProviderPackage, cancelEf, checkTool, clearEfLog, currentTarget, dropDatabase, getEfLog, initEf, installTool, loadContexts, refreshMigrations, removeLastMigration, runEf, setContext, setOption, setProject, setStartup, useEf } from './service';
import './ef.css';
import '../dotnet/tools.css';

const name = (p: string | undefined): string => modelByPath(p)?.name ?? '';

async function chooseInstall(update: boolean): Promise<void> {
  const id = await chooseDialog({ title: update ? 'Update dotnet-ef' : 'Install dotnet-ef', message: 'Portable keeps everything inside the application data folder (no global state). A local manifest writes .config/dotnet-tools.json into your solution folder.', options: [{ id: 'portable', label: 'Portable (recommended)', detail: '<data>/tools/dotnet-ef via --tool-path' }, { id: 'manifest', label: 'Local tool manifest', detail: 'dotnet new tool-manifest + dotnet tool install dotnet-ef' }] });
  if (id === 'portable' || id === 'manifest') await installTool(id, update);
}

async function fix(id: EfFixId): Promise<void> {
  const s = useEf.getState();
  switch (id) {
    case 'addDesign': return addDesignPackage();
    case 'installTool': return chooseInstall(false);
    case 'updateTool': return installTool(s.tool?.mode === 'manifest' ? 'manifest' : 'portable', true).then(() => undefined);
    case 'pickContext': { const c = await chooseDialog({ title: 'DbContext', options: s.contexts.map((x) => ({ id: x.fullName, label: x.name, detail: x.fullName })) }); if (c) setContext(c); return; }
    case 'pickStartup': { const p = await chooseDialog({ title: 'Startup project', options: startupCandidates().map((m) => ({ id: m.path, label: m.name, detail: m.kind })) }); if (p) await setStartup(p); return; }
    case 'addProvider': { const p = await chooseDialog({ title: 'Add a database provider package', options: EF_PROVIDERS.map((x) => ({ id: x, label: x })) }); if (p) await addProviderPackage(p); return; }
    case 'noBuildOff': setOption({ noBuild: false }); setSetting('ef.noBuild', false); return;
    case 'showSettings': openSettings('ef.toolVersion');
  }
}

export default function EfPanel() {
  const st = useEf();
  const models = useProjects((s) => s.version);
  useEffect(() => { void initEf(); }, []);
  const projects = useMemo(() => { const e = efProjects(); return e.length ? e : Object.values(useProjects.getState().models); }, [models]);
  const starts = useMemo(() => startupCandidates(), [models]);
  const startupModel = modelByPath(st.startup);
  const busy = !!st.running;
  const ready = !!st.project && !!st.startup && !!st.tool?.available && !busy;
  const noDesign = !!startupModel && !hasDesignPackage(startupModel);
  const mark = (m: { applied?: boolean }): ReactElement => <span className={`ef-chip ${m.applied === false ? 'pending' : m.applied ? 'applied' : ''}`}>{m.applied === false ? 'Pending' : m.applied ? 'Applied' : 'Unknown'}</span>;

  const more = (e: ReactMouseEvent): void => {
    const t = currentTarget();
    showContextMenu(e, [
      { id: 'info', label: 'DbContext Info', disabled: !ready || !t, run: () => t && void runEf(ef.info(t)) },
      { id: 'list', label: 'List DbContext Classes (dotnet ef)', disabled: !ready || !t, run: () => t && void runEf(ef.listContexts(t)) },
      { id: 'opt', label: 'Optimize DbContext (compiled model)…', disabled: !ready || !t, run: () => t && void runEf(ef.optimize(t, { outputDir: 'CompiledModels' }), { snapshotDir: 'CompiledModels' }) },
      { id: 'bundle', label: 'Create Migrations Bundle…', disabled: !ready || !t, run: () => t && void runEf(ef.bundle(t, { selfContained: false })) },
      menuSeparator('s1'),
      { id: 'scaffold', label: 'Scaffold DbContext from Database…', disabled: !ready, run: () => void showScaffoldDialog() },
      menuSeparator('s2'),
      { id: 'tool', label: 'Update dotnet-ef…', run: () => void chooseInstall(true) },
      { id: 'tools', label: 'Re-check dotnet-ef', run: () => void checkTool() },
      { id: 'reload', label: 'Reload DbContext classes', run: () => void loadContexts() },
    ]);
  };

  return (
    <div className="kc-pane ef-pane">
      <div className="ef-bar">
        <label>DbContext project <Select value={st.project ?? ''} onChange={(v) => void setProject(v)} options={projects.map((m) => ({ value: m.path, label: m.name }))} /></label>
        <label>Startup <Select value={st.startup ?? ''} onChange={(v) => void setStartup(v)} options={starts.map((m) => ({ value: m.path, label: m.name }))} /></label>
        <label>Context <Select value={st.context ?? ''} onChange={(v) => setContext(v || undefined)} options={[{ value: '', label: st.contexts.length ? '(choose…)' : '(none found)' }, ...st.contexts.map((c) => ({ value: c.fullName, label: c.name }))]} /></label>
        <label>Config <Select value={st.configuration} onChange={(v) => setOption({ configuration: v })} options={[{ value: 'Debug', label: 'Debug' }, { value: 'Release', label: 'Release' }]} /></label>
        {startupModel && startupModel.targetFrameworks.length > 1 && <label>Framework <Select value={st.framework} onChange={(v) => setOption({ framework: v })} options={startupModel.targetFrameworks.map((f) => ({ value: f, label: f }))} /></label>}
        <Checkbox checked={st.noBuild} onChange={(v) => { setOption({ noBuild: v }); setSetting('ef.noBuild', v); }} label="--no-build" />
        <Checkbox checked={st.verbose} onChange={(v) => { setOption({ verbose: v }); setSetting('ef.verbose', v); }} label="--verbose" />
      </div>
      <div className="ef-bar" style={{ paddingTop: 0 }}>
        <Button variant="primary" disabled={!ready} onClick={() => void showAddMigrationDialog()}>Add Migration…</Button>
        <Button disabled={!ready || st.migrations.length === 0} onClick={() => void removeLastMigration()}>Remove Last</Button>
        <Button disabled={!ready} onClick={() => void showUpdateDialog()}>Update Database…</Button>
        <Button disabled={!ready} onClick={() => void showScriptDialog()}>Script…</Button>
        <Button disabled={!ready} onClick={() => void dropDatabase()}>Drop Database…</Button>
        <Button onClick={more}>More ▾</Button>
        <IconButton icon="refresh" size="sm" title="Refresh migrations" disabled={!ready} onClick={() => void refreshMigrations()} />
        {busy && <><span className="kc-muted">Running: {st.running}</span><Button onClick={() => void cancelEf()}>Cancel</Button></>}
        <span className="kc-spacer" />
        <span className="kc-muted" title={st.tool?.mode ?? ''}>{st.toolBusy ? 'Checking dotnet-ef…' : st.tool?.available ? `dotnet-ef ${st.tool.version ?? ''} (${st.tool.mode})` : 'dotnet-ef: not found'}</span>
      </div>
      {!st.toolBusy && st.tool && !st.tool.available && (
        <div className="ef-banner warn"><b>dotnet-ef is not installed.</b><span className="ef-detail">{st.tool.message}</span><Button variant="primary" disabled={busy} onClick={() => void chooseInstall(false)}>Install…</Button></div>
      )}
      {noDesign && <div className="ef-banner warn"><b>{name(st.startup)}</b><span className="ef-detail">does not reference Microsoft.EntityFrameworkCore.Design — EF cannot load your DbContext without it.</span><Button disabled={busy} onClick={() => void addDesignPackage()}>Add package</Button></div>}
      {st.guidance.map((g) => (
        <div key={g.id} className="ef-banner err"><b>{g.title}</b><span className="ef-detail">{g.detail}</span>{g.fixes.map((f) => <Button key={f.id} disabled={busy} onClick={() => void fix(f.id)}>{f.label}</Button>)}</div>
      ))}
      {projects.length === 0 ? (
        <div className="kc-empty"><b>No project loaded</b><span>Open a solution or folder that contains a project using Microsoft.EntityFrameworkCore.</span></div>
      ) : (
        <div className="ef-body">
          <div className="ef-mig" role="list" aria-label="Migrations">
            <div className="ef-logbar">Migrations {st.migState === 'loading' ? '(loading…)' : `(${st.migrations.length})`}</div>
            {st.migrations.map((m) => <div key={m.id} role="listitem" className="ef-mig-row"><span>{m.name}</span><span className="id">{m.id.split('_')[0]}</span>{mark(m)}</div>)}
            {st.migNote && <div className="kc-muted" style={{ padding: '4px 10px' }}>{st.migNote}</div>}
            {st.migState === 'idle' && <div className="kc-muted" style={{ padding: '4px 10px' }}>Press Refresh to list migrations (runs <code>dotnet ef migrations list</code>).</div>}
          </div>
          <div className="ef-logwrap">
            <div className="ef-logbar"><span>Log</span><span className="kc-spacer" /><IconButton icon="copy" size="sm" title="Copy log" onClick={() => void writeClipboard(getEfLog().lines().join('\n'))} /><IconButton icon="trash" size="sm" title="Clear log" onClick={clearEfLog} /></div>
            <EfLog />
          </div>
        </div>
      )}
    </div>
  );
}
