import { useEffect, useMemo, useRef, useState } from 'react';
import { platform } from '@/app/services';
import { IconButton } from '@/ui/IconButton';
import { Input } from '@/ui/Input';
import { Select } from '@/ui/Select';
import { UiIcon } from '@/ui/icons/UiIcon';
import { Button } from '@/ui/Button';
import { useProjects } from '../project/projectStore';
import { getSetting } from '../dotnet/toolSettings';
import { listSources, NuGetApi, type PackageHit, type SearchResult } from './nugetApi';
import { NuGetService, useNuGet } from './nugetService';
import '../dotnet/tools.css';

const fmt = (n: number): string => (n >= 1e9 ? `${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(0)}K` : String(n));
const norm = (p: string): string => p.replace(/\\/g, '/').toLowerCase();

type Tab = 'installed' | 'browse' | 'updates';

function PackageDetail({ hit, project, projects, onProject }: { hit: PackageHit; project: string; projects: { value: string; label: string }[]; onProject(p: string): void }) {
  const busy = useNuGet((s) => s.busy);
  const [versions, setVersions] = useState<string[]>(hit.versions);
  const [version, setVersion] = useState(hit.version);
  useEffect(() => {
    setVersions(hit.versions);
    setVersion(hit.version);
    let live = true;
    void NuGetApi.versions(hit.id, hit.versions).then((v) => live && v.length && setVersions(v));
    return () => { live = false; };
  }, [hit]);
  const installed = useProjects.getState().models[Object.keys(useProjects.getState().models).find((k) => k === norm(project)) ?? '']?.packageRefs.find((p) => p.id.toLowerCase() === hit.id.toLowerCase());
  return (
    <div className="kc-nuget-detail">
      <div style={{ fontWeight: 700, fontSize: 15 }}>{hit.id}</div>
      <div className="kc-muted">{hit.authors}{hit.verified ? ' · ✔ verified' : ''}</div>
      <div>{hit.description}</div>
      <div className="kc-muted">{fmt(hit.totalDownloads)} downloads</div>
      <label className="kc-muted">Project</label>
      <Select options={projects} value={project} onChange={onProject} aria-label="Target project" />
      <label className="kc-muted">Version</label>
      <Select options={(versions.length ? versions : [hit.version]).map((v) => ({ value: v, label: v }))} value={version} onChange={setVersion} aria-label="Version" />
      {installed && <div className="kc-muted">Installed: {installed.version ?? '(central)'}</div>}
      <div style={{ display: 'flex', gap: 6 }}>
        <Button variant="primary" disabled={!project || !!busy || installed?.version === version} onClick={() => void NuGetService.install(project, hit.id, version)}>{installed ? 'Update' : 'Install'}</Button>
        <Button onClick={() => void platform().system.openExternal(`https://www.nuget.org/packages/${hit.id}/${version}`)}>nuget.org</Button>
      </div>
    </div>
  );
}

export default function NuGetPanel() {
  const models = useProjects((s) => s.models);
  const refs = useProjects((s) => s.refs);
  const startup = useProjects((s) => s.startupProject);
  const target = useNuGet((s) => s.target);
  const outdated = useNuGet((s) => s.outdated);
  const checking = useNuGet((s) => s.checking);
  const busy = useNuGet((s) => s.busy);
  const [tab, setTab] = useState<Tab>('installed');
  const [query, setQuery] = useState('');
  const [prerelease, setPrerelease] = useState(() => getSetting<boolean>('nuget.includePrerelease'));
  const [sources, setSources] = useState<string[]>([]);
  const [source, setSource] = useState('');
  const [result, setResult] = useState<SearchResult>({ hits: [], demo: false });
  const [loading, setLoading] = useState(false);
  const [sel, setSel] = useState<PackageHit | null>(null);
  const seq = useRef(0);

  const projects = useMemo(() => refs.map((r) => ({ value: r.path, label: r.name })), [refs]);
  const project = target ?? startup ?? projects[0]?.value ?? '';
  const setProject = (p: string): void => useNuGet.setState({ target: p });
  useEffect(() => void listSources().then((s) => { setSources(s); setSource((cur) => cur || s[0] || ''); }), []);

  // Debounced search; stale responses are dropped (cancel-by-sequence).
  useEffect(() => {
    if (tab !== 'browse') return;
    const my = ++seq.current;
    setLoading(true);
    const t = setTimeout(() => {
      void NuGetApi.search(query, { prerelease, source: source || undefined }).then((r) => {
        if (my !== seq.current) return;
        setResult(r);
        setLoading(false);
        setSel((cur) => r.hits.find((h) => h.id === cur?.id) ?? r.hits[0] ?? null);
      });
    }, query ? 300 : 0);
    return () => clearTimeout(t);
  }, [tab, query, prerelease, source]);

  const outdatedFor = (path: string, id: string) => outdated.find((o) => norm(o.projectPath) === norm(path) && o.id.toLowerCase() === id.toLowerCase());
  const modelList = Object.values(models).filter((m) => m.packageRefs.length > 0);

  const seg = (id: Tab, label: string, n?: number) => (
    <button className="kc-toggle" data-on={tab === id} onClick={() => setTab(id)}>{label}{n ? ` (${n})` : ''}</button>
  );

  return (
    <div className="kc-pane">
      <div className="kc-toolbar">
        <span className="kc-seg">{seg('installed', 'Installed')}{seg('browse', 'Browse')}{seg('updates', 'Updates', outdated.length)}</span>
        <span className="kc-sep" />
        {tab === 'browse' && (
          <>
            <Input className="kc-filter" style={{ width: 240 }} placeholder="Search packages (e.g. Serilog)" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search packages" autoFocus />
            <button className="kc-toggle" data-on={prerelease} onClick={() => setPrerelease(!prerelease)}>Prerelease</button>
            {sources.length > 1 && <Select options={sources.map((s) => ({ value: s, label: s.replace(/^https?:\/\//, '').slice(0, 36) }))} value={source} onChange={setSource} style={{ width: 200 }} aria-label="Package source" />}
          </>
        )}
        {tab !== 'browse' && (
          <Button disabled={checking} onClick={() => void NuGetService.checkOutdated(prerelease)}>{checking ? 'Checking…' : 'Check for Updates'}</Button>
        )}
        <span className="kc-spacer" />
        {busy && <span className="kc-muted">{busy}</span>}
        <IconButton icon="build" title="Restore NuGet Packages" size="sm" onClick={() => void NuGetService.restoreAll()} />
      </div>
      {tab === 'browse' && result.demo && <div className="kc-demo-banner">Offline demo data — nuget.org is not reachable from here{result.error ? ` (${result.error.slice(0, 80)})` : ''}. Install actions still run against the project.</div>}

      {tab === 'browse' && (
        <div className="kc-nuget">
          <div className="kc-nuget-list">
            {loading && result.hits.length === 0 && <div className="kc-empty">Searching…</div>}
            {!loading && result.hits.length === 0 && <div className="kc-empty">{result.error ?? 'No packages found.'}</div>}
            {result.hits.map((h) => (
              <div key={h.id} className="kc-pkg" data-active={sel?.id === h.id} onClick={() => setSel(h)}>
                <div className="kc-pkg-icon">{h.id[0]}</div>
                <div className="kc-pkg-body">
                  <div className="kc-pkg-title"><span>{h.id}</span><span className="kc-muted" style={{ fontWeight: 400 }}>{h.version}</span><span className="kc-spacer" /><span className="kc-muted" style={{ fontWeight: 400 }}>{fmt(h.totalDownloads)}</span></div>
                  <div className="kc-pkg-desc">{h.authors} — {h.description}</div>
                </div>
              </div>
            ))}
          </div>
          {sel && <PackageDetail hit={sel} project={project} projects={projects} onProject={setProject} />}
        </div>
      )}

      {tab === 'installed' && (
        <div className="kc-nuget-list">
          {modelList.length === 0 && <div className="kc-empty"><b>No packages</b><span>Projects with PackageReference items are listed here (use Browse to add some).</span></div>}
          {modelList.map((m) => (
            <div key={m.path}>
              <div className="kc-row" data-group style={{ height: 26, background: 'var(--hover)' }}><UiIcon name="package" size={14} /> {m.name} <span className="kc-badge">{m.packageRefs.length}</span></div>
              {m.packageRefs.map((p) => {
                const o = outdatedFor(m.path, p.id);
                return (
                  <div key={p.id} className="kc-row" style={{ height: 28, paddingLeft: 24 }}>
                    <span>{p.id}</span>
                    <span className="kc-muted">{p.version ?? '(central)'}{p.source === 'cpm' ? ' · CPM' : ''}</span>
                    {o && <button className="kc-chip" onClick={() => void NuGetService.update(m.path, p.id, o.latest)}>↑ {o.latest}</button>}
                    <span className="kc-spacer" />
                    <IconButton icon="trash" title={`Remove ${p.id}`} size="sm" disabled={!!busy} onClick={() => void NuGetService.remove(m.path, p.id)} />
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      )}

      {tab === 'updates' && (
        <div className="kc-nuget-list">
          {outdated.length === 0 && <div className="kc-empty"><b>{checking ? 'Checking for updates…' : 'No updates listed'}</b><span>Update checks run on demand: click “Check for Updates”.</span></div>}
          {outdated.map((o) => (
            <div key={`${o.projectPath}|${o.id}`} className="kc-row" style={{ height: 28 }}>
              <UiIcon name="package" size={14} />
              <span>{o.id}</span>
              <span className="kc-muted">{o.resolved || o.requested} → {o.latest}</span>
              <span className="kc-muted">· {o.projectPath.slice(o.projectPath.lastIndexOf('/') + 1)}</span>
              <span className="kc-spacer" />
              <Button disabled={!!busy} onClick={() => void NuGetService.update(o.projectPath, o.id, o.latest)}>Update</Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
