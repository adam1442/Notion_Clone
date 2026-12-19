import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { useProjects } from '@/features/project/projectStore';
import { dirname, normalizeKey } from '@/platform/path';
import { getSetting } from '@/features/settings/api';
import { Button } from '@/ui/Button';
import { runCheck, cancelCheck } from './checks';
import { graphInput } from './depModel';
import { countFor, loadCached, useDeps, type CheckKind } from './depStore';
import { buildGraph } from './graph';
import './dependencies.css';

const GraphView = lazy(() => import('./GraphView'));
const PackagesView = lazy(() => import('./PackagesView'));
const HealthView = lazy(() => import('./HealthView'));

type Tab = 'graph' | 'packages' | 'health';
const CHECKS: { kind: Exclude<CheckKind, 'packages'>; label: string }[] = [{ kind: 'outdated', label: 'Check outdated' }, { kind: 'vulnerable', label: 'Check vulnerable' }, { kind: 'deprecated', label: 'Check deprecated' }];

export default function DependenciesPanel() {
  const refs = useProjects((s) => s.refs);
  const models = useProjects((s) => s.models);
  const solution = useProjects((s) => s.solution);
  const descriptor = useProjects((s) => s.descriptor);
  const results = useDeps((s) => s.results);
  const running = useDeps((s) => s.running);
  const [tab, setTab] = useState<Tab>('graph');
  const target = solution?.path ?? descriptor?.entryPath ?? refs[0]?.path ?? '';
  const key = target || 'none';

  useEffect(() => { if (target) void loadCached(target); }, [target]);

  const graph = useMemo(() => buildGraph(graphInput(refs, models)), [refs, models]);
  const vuln = useMemo(() => {
    const m = new Map<string, number>();
    for (const n of graph.nodes) { const c = countFor(results, 'vulnerable', n.path); if (c) m.set(n.id, c); }
    return m;
  }, [graph, results]);
  const outdated = useMemo(() => {
    const m = new Map<string, number>();
    for (const n of graph.nodes) { const c = countFor(results, 'outdated', n.path); if (c) m.set(normalizeKey(n.path), c); }
    return m;
  }, [graph, results]);

  if (!refs.length) return <div className="dp-root"><div className="dp-empty">Open a solution or project to see its dependencies.</div></div>;
  const run = (k: CheckKind, transitive = false): void => void runCheck(k, target, key, transitive || (k === 'outdated' && getSetting<boolean>('dependencies.includeTransitiveOutdated')));
  const nVuln = countFor(results, 'vulnerable');
  const nOut = countFor(results, 'outdated');
  const nDep = countFor(results, 'deprecated');

  return (
    <div className="dp-root">
      <div className="dp-header">
        <nav className="dp-tabs">
          {(['graph', 'packages', 'health'] as const).map((t) => <button key={t} type="button" className={`dp-tab${tab === t ? ' on' : ''}`} onClick={() => setTab(t)}>{t === 'graph' ? 'Project graph' : t === 'packages' ? 'Packages' : 'Health'}</button>)}
        </nav>
        <span className="dp-badges">
          {graph.cycles.length > 0 && <span className="dp-pill bad" title="ProjectReference cycles">{graph.cycles.length} cycle(s)</span>}
          {results.vulnerable && !results.vulnerable.error && <span className={`dp-pill ${nVuln ? 'bad' : 'ok'}`}>{nVuln} vulnerable</span>}
          {results.outdated && !results.outdated.error && <span className={`dp-pill ${nOut ? 'warn' : 'ok'}`}>{nOut} outdated</span>}
          {results.deprecated && !results.deprecated.error && <span className={`dp-pill ${nDep ? 'warn' : 'ok'}`}>{nDep} deprecated</span>}
        </span>
        <span className="dp-grow" />
        {CHECKS.map((c) => <Button key={c.kind} disabled={!!running} onClick={() => { setTab('health'); run(c.kind); }}>{running === c.kind ? 'Checking…' : c.label}</Button>)}
        {running && <Button onClick={cancelCheck}>Cancel</Button>}
      </div>
      <div className="dp-body">
        <Suspense fallback={<div className="dp-empty">Loading…</div>}>
          {tab === 'graph' && <GraphView graph={graph} vuln={vuln} outdated={outdated} baseDir={target ? dirname(target) : ''} />}
          {tab === 'packages' && <PackagesView models={models} onLoad={(t) => run('packages', t)} onChanged={() => undefined} />}
          {tab === 'health' && <HealthView onUpdated={() => undefined} />}
        </Suspense>
      </div>
    </div>
  );
}
