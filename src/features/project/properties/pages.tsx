import { useState } from 'react';
import { platform } from '@/app/services';
import { historyHooks } from '@/features/history/hooks';
import { NuGetService } from '@/features/nuget/nugetService';
import { useSetting } from '@/features/settings/api';
import { notify } from '@/state/notifications.store';
import { dirname, normalizeKey, relative } from '@/platform/path';
import { Button } from '@/ui/Button';
import { Input } from '@/ui/Input';
import { Select } from '@/ui/Select';
import { confirmDialog } from '../dialogs';
import { COPY_VALUES } from '../msbuildxml/catalog/items';
import { editProjectFile } from '../msbuildxml/io';
import { latestVersion, searchPackageIds } from '../msbuildxml/lang/packages';
import { useProjects } from '../projectStore';
import { usePropsEditor } from './store';

const BUILD_ACTIONS = ['None', 'Content', 'Resource', 'EmbeddedResource', 'Page', 'Compile'];

async function edit(path: string, label: string, fn: Parameters<typeof editProjectFile>[2]): Promise<void> {
  const r = await editProjectFile(path, label, fn);
  if (!r.ok) notify({ kind: 'error', title: 'Project Properties', message: r.error ?? 'The change could not be written.' });
  await usePropsEditor.getState().reload();
}

export function DependenciesPage() {
  const path = usePropsEditor((s) => s.path) as string;
  const ctx = usePropsEditor((s) => s.ctx);
  const refs = useProjects((s) => s.refs);
  const model = useProjects((s) => s.models[normalizeKey(path)]);
  const confirmEdit = useSetting<boolean>('project.confirmBeforeEdit');
  const [busy, setBusy] = useState(false);
  const [newId, setNewId] = useState('');
  const [newVer, setNewVer] = useState('');
  const [hits, setHits] = useState<string[]>([]);
  const [latest, setLatest] = useState<Record<string, string>>({});
  const [refPick, setRefPick] = useState('');
  const [fw, setFw] = useState('');
  if (!ctx) return null;
  const pkgs = ctx.editor.items('PackageReference').filter((i) => i.spec === 'Include');
  const central = new Map((model?.packageRefs ?? []).filter((p) => p.source === 'cpm').map((p) => [p.id.toLowerCase(), p.version]));
  const projRefs = ctx.editor.items('ProjectReference').filter((i) => i.spec === 'Include');
  const fwRefs = ctx.editor.items('FrameworkReference').filter((i) => i.spec === 'Include');
  const files = [path, ...(ctx.cpmFile ? [ctx.cpmFile] : [])];
  const run = async (label: string, fn: () => Promise<unknown>): Promise<void> => {
    setBusy(true);
    try { await historyHooks.beforeOperation(label, files); await fn(); } finally { setBusy(false); await usePropsEditor.getState().reload(); }
  };
  const lookup = (q: string): void => {
    setNewId(q);
    void searchPackageIds(q, false, { isCancellationRequested: false }).then((r) => setHits(r && !r.offline ? r.hits.slice(0, 8).map((h) => h.id) : []));
  };
  const checkUpdates = async (): Promise<void> => {
    setBusy(true);
    const out: Record<string, string> = {};
    for (const p of pkgs.slice(0, 40)) { const v = await latestVersion(p.value).catch(() => null); if (v) out[p.value] = v; }
    setLatest(out);
    setBusy(false);
  };
  const candidates = refs.filter((r) => normalizeKey(r.path) !== normalizeKey(path) && !projRefs.some((p) => normalizeKey(p.value.replaceAll('\\', '/')).endsWith(normalizeKey(r.path).split('/').pop() ?? '#')));

  return (
    <div>
      <h3>NuGet packages {ctx.cpmFile && <span className="mp-badge" data-src="props">Central Package Management</span>}</h3>
      <div className="mp-actions">
        <Button disabled={busy || !pkgs.length} onClick={() => void checkUpdates()}>Check for updates</Button>
        <Button onClick={() => void NuGetService.restoreAll(path)}>Restore</Button>
      </div>
      <table className="mp-table">
        <thead><tr><th>Package</th><th>Version</th><th>PrivateAssets</th><th>IncludeAssets</th><th /></tr></thead>
        <tbody>
          {pkgs.map((p) => {
            const ver = p.attrs.Version ?? p.meta.Version ?? central.get(p.value.toLowerCase()) ?? '';
            const l = latest[p.value];
            return (
              <tr key={p.value}>
                <td>{p.value}{p.conditional && <span className="mp-badge" data-src="conditional">conditional</span>}</td>
                <td>{p.attrs.Version || p.meta.Version ? ver : <span className="mp-hint">{ver ? `${ver} (central)` : '(central)'}</span>}{l && l !== ver && <span className="mp-badge" data-src="props"> {l} available</span>}</td>
                <td>{p.attrs.PrivateAssets ?? p.meta.PrivateAssets ?? ''}</td>
                <td>{p.attrs.IncludeAssets ?? p.meta.IncludeAssets ?? ''}</td>
                <td>
                  {l && l !== ver && <Button disabled={busy} onClick={() => void run(`Update ${p.value}`, () => NuGetService.update(path, p.value, l))}>Update</Button>}{' '}
                  <Button disabled={busy} onClick={() => void (async () => { if (confirmEdit && !(await confirmDialog({ title: 'Remove package', message: `Remove ${p.value} from this project?`, confirmLabel: 'Remove' }))) return; await run(`Remove ${p.value}`, () => NuGetService.remove(path, p.value)); })()}>Remove</Button>
                </td>
              </tr>
            );
          })}
          {!pkgs.length && <tr><td colSpan={5} className="mp-hint">No package references.</td></tr>}
        </tbody>
      </table>
      <div className="mp-actions">
        <Input list="mp-pkg-hits" placeholder="Package id" value={newId} onChange={(e) => lookup(e.target.value)} />
        <datalist id="mp-pkg-hits">{hits.map((h) => <option key={h} value={h} />)}</datalist>
        <Input placeholder="Version (latest)" value={newVer} onChange={(e) => setNewVer(e.target.value)} style={{ width: 130 }} />
        <Button variant="primary" disabled={busy || !newId.trim()} onClick={() => void run(`Add ${newId}`, async () => { await NuGetService.install(path, newId.trim(), newVer.trim() || undefined); setNewId(''); setNewVer(''); })}>Add package</Button>
      </div>

      <h3>Project references</h3>
      <table className="mp-table"><tbody>
        {projRefs.map((p) => (
          <tr key={p.value}><td>{p.value}</td><td style={{ width: 90 }}><Button onClick={() => void (async () => { if (confirmEdit && !(await confirmDialog({ title: 'Remove reference', message: `Remove the reference to ${p.value}?`, confirmLabel: 'Remove' }))) return; await edit(path, 'Remove project reference', (ed) => ed.removeItem('ProjectReference', 'Include', p.value)); })()}>Remove</Button></td></tr>
        ))}
        {!projRefs.length && <tr><td className="mp-hint">No project references.</td></tr>}
      </tbody></table>
      <div className="mp-actions">
        <Select value={refPick} onChange={setRefPick} options={[{ value: '', label: 'Add a solution project…' }, ...candidates.map((r) => ({ value: r.path, label: r.name }))]} />
        <Button disabled={!refPick} onClick={() => { const rel = relative(dirname(path), refPick).replaceAll('/', '\\'); setRefPick(''); void edit(path, 'Add project reference', (ed) => ed.addItem('ProjectReference', 'Include', rel)); }}>Add reference</Button>
      </div>

      <h3>Framework references</h3>
      <table className="mp-table"><tbody>
        {fwRefs.map((p) => <tr key={p.value}><td>{p.value}</td><td style={{ width: 90 }}><Button onClick={() => void edit(path, 'Remove framework reference', (ed) => ed.removeItem('FrameworkReference', 'Include', p.value))}>Remove</Button></td></tr>)}
        {!fwRefs.length && <tr><td className="mp-hint">None (implicit references come from the SDK).</td></tr>}
      </tbody></table>
      <div className="mp-actions">
        <Input list="mp-fw" placeholder="Microsoft.AspNetCore.App" value={fw} onChange={(e) => setFw(e.target.value)} />
        <datalist id="mp-fw"><option value="Microsoft.AspNetCore.App" /><option value="Microsoft.WindowsDesktop.App.WPF" /><option value="Microsoft.WindowsDesktop.App.WindowsForms" /></datalist>
        <Button disabled={!fw.trim()} onClick={() => { const v = fw.trim(); setFw(''); void edit(path, 'Add framework reference', (ed) => ed.addItem('FrameworkReference', 'Include', v)); }}>Add</Button>
      </div>
    </div>
  );
}

export function ItemsPage() {
  const path = usePropsEditor((s) => s.path) as string;
  const ctx = usePropsEditor((s) => s.ctx);
  if (!ctx) return null;
  const items = ctx.editor.items().filter((i) => BUILD_ACTIONS.includes(i.type) && i.spec !== '' && !(i.type === 'Compile' && !i.value.includes('*') && !i.attrs.Link)).slice(0, 300);
  const copy = (i: (typeof items)[number]): string => i.meta.CopyToOutputDirectory ?? i.attrs.CopyToOutputDirectory ?? '';
  const changeAction = (i: (typeof items)[number], to: string): void => {
    const keep: [string, string][] = Object.entries(i.meta);
    void edit(path, 'Change build action', (ed) => {
      const r = ed.removeItem(i.type, i.spec as 'Include', i.value);
      if (!r.ok) return r;
      return ed.addItem(to, i.spec as 'Include', i.value, [], keep);
    });
  };
  const add = async (): Promise<void> => {
    const f = await platform().dialog.pickFile({ title: 'Add file to project' });
    if (!f) return;
    const rel = relative(dirname(path), f).replaceAll('/', '\\');
    await edit(path, 'Add item', (ed) => ed.addItem('None', 'Include', rel, [], [['CopyToOutputDirectory', 'PreserveNewest']]));
  };
  return (
    <div>
      <div className="mp-actions"><Button onClick={() => void add()}>Add file…</Button><span className="mp-hint">Explicit None / Content / Resource / EmbeddedResource / Page items. Default globs of the SDK are not listed.</span></div>
      <table className="mp-table">
        <thead><tr><th>Item</th><th>Build action</th><th>Copy to output directory</th></tr></thead>
        <tbody>
          {items.map((i) => (
            <tr key={`${i.type}:${i.spec}:${i.value}`}>
              <td>{i.spec !== 'Include' && <span className="mp-badge">{i.spec}</span>} {i.value}</td>
              <td style={{ width: 170 }}><Select value={i.type} disabled={i.conditional || i.spec !== 'Include'} onChange={(v) => changeAction(i, v)} options={BUILD_ACTIONS.map((b) => ({ value: b, label: b }))} /></td>
              <td style={{ width: 200 }}><Select value={copy(i)} disabled={i.conditional} onChange={(v) => void edit(path, 'Edit item metadata', (ed) => ed.updateItem(i.type, i.spec as 'Include', i.value, { CopyToOutputDirectory: v || null }))} options={[{ value: '', label: '(not set)' }, ...COPY_VALUES.map((c) => ({ value: c, label: c }))]} /></td>
            </tr>
          ))}
          {!items.length && <tr><td colSpan={3} className="mp-hint">No explicit items.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

export function AdvancedPage() {
  const ctx = usePropsEditor((s) => s.ctx);
  if (!ctx) return null;
  const props = ctx.editor.properties();
  return (
    <div>
      <h3>All properties in this file</h3>
      <table className="mp-table">
        <thead><tr><th>Name</th><th>Value</th><th>Condition</th></tr></thead>
        <tbody>
          {props.map((p, i) => <tr key={`${p.name}${i}`}><td>{p.name}</td><td>{p.value}</td><td className="mp-hint">{p.ownCondition ?? p.groupCondition ?? ''}</td></tr>)}
          {!props.length && <tr><td colSpan={3} className="mp-hint">No properties.</td></tr>}
        </tbody>
      </table>
      <h3>Imports</h3>
      <table className="mp-table"><tbody>
        {ctx.imports.map((im, i) => <tr key={`${im.target}${i}`}><td style={{ width: 90 }}><span className="mp-badge">{im.kind}</span></td><td>{im.target}</td><td className="mp-hint">{im.condition ?? ''}</td></tr>)}
        {!ctx.imports.length && <tr><td className="mp-hint">No imports.</td></tr>}
      </tbody></table>
      <p className="mp-hint">Provenance is an approximation: this file, the Directory.Build.props chain and catalog defaults. Property functions and Exists() conditions are not evaluated.</p>
    </div>
  );
}

export function SolutionPage() {
  const solution = useProjects((s) => s.solution);
  const refs = useProjects((s) => s.refs);
  const startup = useProjects((s) => s.startupProject);
  const setStartup = useProjects((s) => s.setStartup);
  return (
    <div>
      <h3>Solution</h3>
      <div className="mp-hint">{solution ? `${solution.name} (${solution.format}) · ${solution.projects.length} projects` : 'No solution is open (folder or single-project workspace).'}</div>
      <div className="mp-field"><label className="mp-label">Startup project</label><div className="mp-control"><Select value={startup ?? ''} onChange={(v) => setStartup(v || undefined)} options={[{ value: '', label: '(automatic)' }, ...refs.map((r) => ({ value: r.path, label: r.name }))]} /></div></div>
      <h3>Configurations</h3>
      <div className="mp-hint">{(solution?.configurations ?? ['Debug|Any CPU', 'Release|Any CPU']).join(' · ')} (read-only)</div>
    </div>
  );
}
