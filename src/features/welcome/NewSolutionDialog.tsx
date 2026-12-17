import { useEffect, useMemo, useState } from 'react';
import { platform } from '@/app/services';
import { openWorkspace } from '@/features/project/workspaceOpen';
import { useWorkspace } from '@/state/workspace.store';
import { notify } from '@/state/notifications.store';
import { Checkbox } from '@/ui/Checkbox';
import { Dialog } from '@/ui/Dialog';
import { Input } from '@/ui/Input';
import { Select } from '@/ui/Select';
import { Button } from '@/ui/Button';
import { DotnetService, useDotnetInfo } from '@/features/dotnet/service';
import type { DotnetTemplate } from '@/features/dotnet/templateCatalog';
import { EditorService } from '@/features/editor/service/EditorService';
import { dirname, join } from '@/platform/path';
import { createFromRequest, DEFAULT_OPTIONS, plan, validateName, validatePaths, type NewRequest, type Step, type TemplateOptions } from './newProject';

const LOC_KEY = 'newSolution.lastLocation';
const CANDIDATE_TFMS = ['net11.0', 'net10.0', 'net9.0', 'net8.0'];
const SOLUTION_ONLY = '__solution-only__';
const OPTION_ROWS: { key: keyof TemplateOptions; label: string; only?: string[] }[] = [
  { key: 'topLevelStatements', label: 'Do not use top-level statements', only: ['console'] },
  { key: 'nullable', label: 'Enable nullable reference types' },
  { key: 'implicitUsings', label: 'Enable implicit global usings' },
  { key: 'useControllers', label: 'Use controllers (instead of minimal APIs)', only: ['webapi'] },
  { key: 'https', label: 'Configure for HTTPS', only: ['web', 'webapi', 'mvc', 'razor', 'blazor'] },
  { key: 'authNone', label: 'Authentication: None', only: ['mvc', 'razor', 'blazor'] },
  { key: 'openApi', label: 'Enable OpenAPI support', only: ['webapi'] },
  { key: 'docker', label: 'Enable Docker support', only: ['web', 'webapi', 'mvc', 'razor', 'blazor', 'worker'] },
];
const WANTED = ['console', 'classlib', 'web', 'webapi', 'mvc', 'razor', 'blazor', 'worker', 'xunit', 'nunit', 'mstest', 'wpf', 'winforms'];

export interface NewSolutionProps { mode: 'solution' | 'project'; existingSolution?: string; location?: string; close(): void }

export function NewSolutionDialog({ mode, existingSolution, location, close }: NewSolutionProps) {
  const info = useDotnetInfo((s) => s.info);
  const [templates, setTemplates] = useState<DotnetTemplate[]>([]);
  const [selected, setSelected] = useState<string>(mode === 'solution' ? 'console' : 'classlib');
  const [req, setReq] = useState<NewRequest>({ mode, template: null, solutionName: 'MySolution', projectName: 'MySolution', location: location ?? '', createSolutionDir: true, format: 'slnx', framework: '', language: 'C#', options: DEFAULT_OPTIONS, git: false, existingSolution });
  const [linked, setLinked] = useState(true);
  const [pathError, setPathError] = useState<string>();
  const [steps, setSteps] = useState<Step[]>([]);
  const [subdirs, setSubdirs] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    void DotnetService.info();
    void DotnetService.templates().then((all) => setTemplates(WANTED.map((s) => all.find((t) => t.shortName === s && t.kind === 'project')).filter((t): t is DotnetTemplate => !!t)));
    if (mode === 'project') {
      const sln = existingSolution ?? '';
      const slnDir = sln ? dirname(sln) : '';
      setReq((r) => ({ ...r, location: location || slnDir }));
      if (slnDir) void platform().fs.readDir(slnDir).then((es) => setSubdirs(es.filter((e) => e.kind === 'dir' && !e.name.startsWith('.') && !['bin', 'obj', 'node_modules', 'packages', 'TestResults'].includes(e.name)).map((e) => e.name).sort((a, b) => a.localeCompare(b)))).catch(() => setSubdirs([]));
    } else if (!location) void (async () => {
      const saved = await platform().store.get<string>(LOC_KEY);
      const home = (await platform().system.info()).homeDir.replace(/\\/g, '/');
      setReq((r) => ({ ...r, location: saved ?? `${home}/source/repos` }));
    })();
  }, [location, mode, existingSolution]);

  const template = selected === SOLUTION_ONLY ? null : templates.find((t) => t.shortName === selected) ?? null;
  const modern = useMemo(() => info.tfms.filter((t) => /^net\d+\.\d+$/.test(t)).sort((a, b) => parseFloat(b.slice(3)) - parseFloat(a.slice(3))), [info.tfms]);
  const tfmOptions = useMemo(() => {
    const installed = new Set(info.tfms);
    const all = Array.from(new Set([...CANDIDATE_TFMS, ...modern])).sort((a, b) => parseFloat(b.slice(3)) - parseFloat(a.slice(3)));
    const std = selected === 'classlib' ? info.tfms.filter((t) => t.startsWith('netstandard')).sort().reverse() : [];
    return [...all, ...std].map((t) => ({ value: t, label: installed.has(t) ? t : `${t} — SDK ${t.replace(/^net(\d+).*/, '$1')} not installed` }));
  }, [info.tfms, modern, selected]);
  useEffect(() => {
    if (!req.framework && info.tfms.length) setReq((r) => ({ ...r, framework: modern[0] ?? info.tfms[0] }));
  }, [info.tfms, modern, req.framework]);

  const full: NewRequest = { ...req, template };
  const solutionErr = mode === 'solution' ? validateName(req.solutionName, 'Solution name') : undefined;
  const projectErr = template ? validateName(req.projectName, 'Project name') : undefined;
  const sdkErr = template?.framework && req.framework && !info.tfms.includes(req.framework) ? `${req.framework} needs a newer SDK than the installed ones.` : undefined;
  const locErr = req.location.trim() ? undefined : 'Location is required.';
  const planned = plan(full);

  useEffect(() => {
    if (solutionErr || projectErr || locErr) { setPathError(undefined); return; }
    const h = setTimeout(() => void validatePaths(full).then(setPathError), 250);
    return () => clearTimeout(h);
  }, [req.solutionName, req.projectName, req.location, req.createSolutionDir, req.format, selected, solutionErr, projectErr, locErr]); // eslint-disable-line react-hooks/exhaustive-deps

  const invalid = !!(solutionErr || projectErr || locErr || pathError || sdkErr);
  const patch = (p: Partial<NewRequest>): void => setReq((r) => ({ ...r, ...p }));
  const visibleOptions = OPTION_ROWS.filter((o) => template && (!o.only || o.only.includes(template.shortName)));

  const create = async (): Promise<void> => {
    setBusy(true); setError(undefined);
    try {
      const res = await createFromRequest(full, setSteps);
      if (mode === 'solution') await platform().store.set(LOC_KEY, req.location);
      if (mode === 'solution' && res.solutionFile) await openWorkspace(res.solutionFile);
      else if (existingSolution) await openWorkspace(existingSolution);
      if (res.mainFile) await EditorService.openFile(res.mainFile);
      if (res.gitOk === false) notify({ kind: 'warning', group: 'git', title: 'Git repository was not created', message: 'git is not available. Use Git ▸ Create Git Repository later.' });
      close();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  const groups = useMemo(() => {
    const m = new Map<string, DotnetTemplate[]>();
    for (const t of templates) m.set(t.category, [...(m.get(t.category) ?? []), t]);
    return Array.from(m.entries());
  }, [templates]);

  return (
    <Dialog
      open
      title={mode === 'solution' ? 'New Solution' : 'New Project'}
      width={900}
      onClose={() => { if (!busy) close(); }}
      buttons={[
        { id: 'cancel', label: 'Cancel', disabled: busy, onClick: close },
        { id: 'create', label: busy ? 'Creating…' : 'Create', primary: true, disabled: busy || invalid, onClick: () => void create() },
      ]}
    >
      <div className="ns-root">
        <div className="ns-list" role="listbox" aria-label="Templates">
          {mode === 'solution' && <div role="option" aria-selected={selected === SOLUTION_ONLY} className="st-list-item" data-selected={selected === SOLUTION_ONLY || undefined} onClick={() => setSelected(SOLUTION_ONLY)}>Solution only</div>}
          <div className="ns-head">.NET</div>
          {groups.map(([cat, list]) => (
            <div key={cat}>
              <div className="ns-cat">{cat}</div>
              {list.map((t) => <div key={t.shortName} role="option" aria-selected={selected === t.shortName} className="st-list-item" data-selected={selected === t.shortName || undefined} onClick={() => setSelected(t.shortName)}>{t.name}</div>)}
            </div>
          ))}
        </div>
        <div className="ns-form">
          {template && <div className="st-note">{template.description}</div>}
          {mode === 'solution' && (
            <label className="ns-field"><span>Solution name</span><Input autoFocus value={req.solutionName} invalid={!!solutionErr} onChange={(e) => { patch({ solutionName: e.target.value, ...(linked ? { projectName: e.target.value } : {}) }); }} /></label>
          )}
          {template && <label className="ns-field"><span>Project name</span><Input value={req.projectName} invalid={!!projectErr} onChange={(e) => { setLinked(false); patch({ projectName: e.target.value }); }} /></label>}
          {mode === 'solution' && (
            <label className="ns-field"><span>Location</span>
              <span className="st-inline" style={{ display: 'flex' }}>
                <Input style={{ flex: 1 }} value={req.location} invalid={!!locErr} onChange={(e) => patch({ location: e.target.value })} />
                <Button onClick={() => void platform().dialog.pickFolder({ title: 'Select location' }).then((p) => { if (p) patch({ location: p.replace(/\\/g, '/') }); })}>Browse…</Button>
              </span>
            </label>
          )}
          {mode === 'project' && (
            <>
              <label className="ns-field"><span>Location</span>
                <span className="st-inline" style={{ display: 'flex' }}>
                  <Input style={{ flex: 1 }} value={req.location} invalid={!!locErr} onChange={(e) => patch({ location: e.target.value })} />
                  <Button onClick={() => void platform().dialog.pickFolder({ title: 'Select project location' }).then((p) => { if (p) patch({ location: p.replace(/\\/g, '/') }); })}>Browse…</Button>
                </span>
              </label>
              {existingSolution && subdirs.length > 0 && (
                <label className="ns-field"><span>Solution folder</span>
                  <Select
                    value={subdirs.find((d) => req.location.replace(/\/+$/, '') === join(dirname(existingSolution), d)) ?? (req.location.replace(/\/+$/, '') === dirname(existingSolution) ? '__root__' : '__custom__')}
                    onChange={(v) => { if (v !== '__custom__') patch({ location: v === '__root__' ? dirname(existingSolution) : join(dirname(existingSolution), v) }); }}
                    options={[{ value: '__root__', label: '(solution root)' }, ...subdirs.map((d) => ({ value: d, label: d })), { value: '__custom__', label: '(custom location)' }]}
                  />
                </label>
              )}
            </>
          )}
          {mode === 'solution' && <Checkbox checked={req.createSolutionDir} onChange={(v) => patch({ createSolutionDir: v })} label="Create directory for solution" />}
          {mode === 'solution' && (
            <label className="ns-field"><span>Solution format</span>
              <Select value={req.format} onChange={(v) => patch({ format: v as 'slnx' | 'sln' })} options={[{ value: 'slnx', label: '.slnx (XML, recommended)' }, { value: 'sln', label: '.sln (classic)' }]} />
            </label>
          )}
          {template?.framework && (
            <label className="ns-field"><span>Framework</span><Select value={req.framework} onChange={(v) => patch({ framework: v })} options={tfmOptions} /></label>
          )}
          {template && template.language !== '' && (
            <label className="ns-field"><span>Language</span><Select value={req.language} onChange={(v) => patch({ language: v as 'C#' | 'F#' | 'VB' })} options={[{ value: 'C#', label: 'C#' }, { value: 'F#', label: 'F#' }, { value: 'VB', label: 'Visual Basic' }]} /></label>
          )}
          {visibleOptions.map((o) => (
            <Checkbox key={o.key} checked={o.key === 'topLevelStatements' ? !req.options.topLevelStatements : req.options[o.key]} onChange={(v) => patch({ options: { ...req.options, [o.key]: o.key === 'topLevelStatements' ? !v : v } })} label={o.label} />
          ))}
          {mode === 'solution' && <Checkbox checked={req.git} onChange={(v) => patch({ git: v })} label="Create Git repository (with .gitignore)" />}
          {(solutionErr || projectErr || locErr || pathError || sdkErr) && <div className="st-error" role="alert">{solutionErr ?? projectErr ?? locErr ?? sdkErr ?? pathError}</div>}
          {info.sdks.length === 0 && <div className="st-note">No .NET SDK was detected — creation will fail until one is installed.</div>}
          <div className="ns-plan" aria-live="polite">Will create: <b>{planned.projectFile ?? planned.solutionFile ?? planned.solutionDir}</b></div>
          {steps.length > 0 && (
            <ol className="ns-steps" aria-label="Progress">
              {steps.map((s) => <li key={s.id} data-state={s.state}>{s.state === 'done' ? '✓' : s.state === 'failed' ? '✗' : s.state === 'running' ? '…' : '○'} {s.label}{s.detail && <pre className="st-pre">{s.detail}</pre>}</li>)}
            </ol>
          )}
          {error && <div className="st-error" role="alert">{error}</div>}
        </div>
      </div>
    </Dialog>
  );
}

/** “Add Existing Project…”: picks a project file and adds it to the open solution. */
export async function addExistingProject(solution?: string): Promise<void> {
  const sln = solution ?? useWorkspace.getState().entryFile;
  if (!sln || !/\.(sln|slnx)$/i.test(sln)) { notify({ kind: 'info', title: 'Open a solution first' }); return; }
  const file = await platform().dialog.pickFile({ title: 'Add Existing Project', filters: [{ name: 'Projects', extensions: ['csproj', 'fsproj', 'vbproj'] }] });
  if (!file) return;
  const { dotnetCommands } = await import('@/features/dotnet/commands');
  const res = await DotnetService.capture(dotnetCommands.slnAdd(sln, [file.replace(/\\/g, '/')]), { label: 'dotnet sln add' });
  if (res.code !== 0) { notify({ kind: 'error', group: 'project', title: 'Could not add project', message: res.lines.slice(-3).join('\n') }); return; }
  await openWorkspace(sln);
}

export default NewSolutionDialog;
