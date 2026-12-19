import { useMemo, useState } from 'react';
import { NuGetService } from '@/features/nuget/nugetService';
import type { ProjectModel } from '@/features/project/types';
import { basename, normalizeKey } from '@/platform/path';
import { notify } from '@/state/notifications.store';
import { Button } from '@/ui/Button';
import { Checkbox } from '@/ui/Checkbox';
import { Input } from '@/ui/Input';
import { Select } from '@/ui/Select';
import { findConflicts } from './depModel';
import { ageText, useDeps } from './depStore';
import type { PkgEntry } from './dotnetList';

interface Row { project: string; id: string; version: string; framework?: string; transitive: boolean; entry?: PkgEntry }
interface Props { models: Record<string, ProjectModel>; onLoad(transitive: boolean): void; onChanged(): void }

export default function PackagesView({ models, onLoad, onChanged }: Props) {
  const result = useDeps((s) => s.results.packages);
  const health = useDeps((s) => s.results);
  const running = useDeps((s) => s.running);
  const [project, setProject] = useState('');
  const [q, setQ] = useState('');
  const [onlyConflicts, setOnlyConflicts] = useState(false);
  const [showTransitive, setShowTransitive] = useState(false);
  const conflicts = useMemo(() => findConflicts(models), [models]);
  const conflictIds = useMemo(() => new Map(conflicts.map((c) => [c.id, c])), [conflicts]);

  const rows = useMemo<Row[]>(() => {
    if (result && !result.error && result.entries.length) return result.entries.map((e) => ({ project: e.project, id: e.id, version: e.resolved ?? e.requested ?? '', framework: e.framework, transitive: e.transitive, entry: e }));
    return Object.values(models).flatMap((m) => m.packageRefs.map((p) => ({ project: m.path, id: p.id, version: p.version ?? '(central)', transitive: false })));
  }, [models, result]);

  const needle = q.trim().toLowerCase();
  const shown = rows.filter((r) => (showTransitive || !r.transitive) && (!project || normalizeKey(r.project) === normalizeKey(project)) && (!needle || r.id.toLowerCase().includes(needle)) && (!onlyConflicts || conflictIds.has(r.id)));
  const flags = (r: Row): string[] => {
    const f: string[] = [];
    if (health.vulnerable?.entries.some((e) => e.id === r.id && normalizeKey(e.project) === normalizeKey(r.project) && e.vulns.length)) f.push('vulnerable');
    if (health.outdated?.entries.some((e) => e.id === r.id && normalizeKey(e.project) === normalizeKey(r.project) && e.latest && e.latest !== e.resolved)) f.push('outdated');
    if (health.deprecated?.entries.some((e) => e.id === r.id && normalizeKey(e.project) === normalizeKey(r.project) && e.deprecated)) f.push('deprecated');
    return f;
  };
  const consolidate = async (id: string): Promise<void> => {
    const c = conflictIds.get(id);
    if (!c) return;
    let ok = true;
    for (const v of c.versions.slice(1)) for (const p of v.projects) ok = (await NuGetService.update(p, id, c.highest)) && ok;
    notify(ok ? { kind: 'success', title: 'Dependencies', message: `${id} consolidated to ${c.highest}.`, timeoutMs: 4000 } : { kind: 'error', title: 'Dependencies', message: `Some projects could not be updated to ${c.highest}.` });
    onChanged();
  };

  return (
    <div className="dp-pkgs">
      <div className="dp-toolbar">
        <Select value={project} options={[{ value: '', label: 'All projects' }, ...Object.values(models).map((m) => ({ value: m.path, label: m.name }))]} onChange={setProject} aria-label="Project" />
        <Input className="dp-filter" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter packages…" aria-label="Filter packages" />
        <Checkbox checked={onlyConflicts} onChange={setOnlyConflicts} label={`Version conflicts only (${conflicts.length})`} />
        <Checkbox checked={showTransitive} onChange={setShowTransitive} label="Transitive" />
        <span className="dp-grow" />
        <Button disabled={!!running} onClick={() => onLoad(showTransitive)} title="Runs “dotnet list package --format json” (needs a restored project)">{result ? 'Reload resolved versions' : 'Load resolved versions'}</Button>
        {result && <span className="dp-dim">{result.error ? 'failed' : `resolved ${ageText(result.at)}`}</span>}
      </div>
      {result?.error && <div className="dp-error">{result.error}</div>}
      {showTransitive && !result?.entries.some((e) => e.transitive) && <div className="dp-warn">Transitive packages are only known after “Load resolved versions” with the Transitive box ticked.</div>}
      <table className="dp-table">
        <thead><tr><th>Package</th><th>Project</th><th>Version</th><th>Status</th><th /></tr></thead>
        <tbody>
          {shown.slice(0, 600).map((r) => {
            const c = conflictIds.get(r.id);
            return (
              <tr key={`${r.project}|${r.framework}|${r.id}|${r.transitive}`}>
                <td><code>{r.id}</code>{r.transitive && <span className="dp-badge">transitive</span>}</td>
                <td title={r.project}>{basename(r.project)}{r.framework && <span className="dp-dim"> {r.framework}</span>}</td>
                <td>{r.version}</td>
                <td>{c && <span className="dp-sev Moderate" title={c.versions.map((v) => `${v.version}: ${v.projects.map((p) => basename(p)).join(', ')}`).join('\n')}>conflict ({c.versions.length})</span>}{flags(r).map((f) => <span key={f} className={`dp-sev ${f === 'vulnerable' ? 'High' : 'Low'}`}>{f}</span>)}</td>
                <td>{c && !r.transitive && r.version !== c.highest && <Button onClick={() => void consolidate(r.id)}>Consolidate to {c.highest}</Button>}</td>
              </tr>
            );
          })}
          {!shown.length && <tr><td colSpan={5} className="dp-empty">No packages.</td></tr>}
        </tbody>
      </table>
      {shown.length > 600 && <div className="dp-dim">Showing the first 600 of {shown.length}; narrow the filter.</div>}
    </div>
  );
}
