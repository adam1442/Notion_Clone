import type { NodeRef } from './scopes';
import { countEntries, type GroupBy, type OutcomeFilter, useTests } from './store';
import { emptyCounters, type Counters, type Outcome, type TestEntry } from './types';

export interface Row {
  id: string;
  depth: number;
  kind: 'project' | 'namespace' | 'class' | 'test' | 'row' | 'outcome';
  label: string;
  sub?: string;
  node: NodeRef;
  outcome: Outcome;
  counters: Counters;
  durationMs: number;
  expandable: boolean;
  open: boolean;
  entry?: TestEntry;
  /** Multi-targeted project: offer a TFM choice. */
  tfms?: string[];
  keys: string[];
}

type State = ReturnType<typeof useTests.getState>;

const ORDER: Outcome[] = ['failed', 'running', 'queued', 'skipped', 'notRun', 'passed'];

function aggregate(c: Counters, running: boolean): Outcome {
  if (running) return 'running';
  if (c.failed) return 'failed';
  if (c.passed && !c.notRun && !c.skipped) return 'passed';
  if (c.passed) return 'passed';
  if (c.skipped && !c.notRun) return 'skipped';
  return 'notRun';
}

const pass = (s: State, e: TestEntry, filter: OutcomeFilter, search: string, hidePassed: boolean): boolean => {
  const o = s.results[e.key]?.outcome ?? (e.skip ? 'skipped' : 'notRun');
  if (filter === 'failed' && o !== 'failed') return false;
  if (filter === 'passed' && o !== 'passed') return false;
  if (filter === 'skipped' && o !== 'skipped') return false;
  if (filter === 'notRun' && o !== 'notRun') return false;
  if (hidePassed && o === 'passed') return false;
  if (search && !`${e.id} ${e.name}`.toLowerCase().includes(search)) return false;
  return true;
};

const shortCls = (e: TestEntry): string => (e.ns && e.cls.startsWith(`${e.ns}.`) ? e.cls.slice(e.ns.length + 1) : e.cls);

export function buildRows(s: State): Row[] {
  const search = s.search.trim().toLowerCase();
  const rows: Row[] = [];
  const open = (id: string, dflt: boolean): boolean => s.open[id] ?? dflt;
  const entriesOf = (list: TestEntry[]): TestEntry[] => list.filter((e) => pass(s, e, s.filter, search, s.hidePassed));
  const isRunning = (es: TestEntry[]): boolean => es.some((e) => s.results[e.key]?.outcome === 'running');
  const sum = (es: TestEntry[]): { c: Counters; keys: string[] } => ({ c: countEntries(s, es), keys: es.map((e) => e.key) });

  const pushTests = (es: TestEntry[], depth: number): void => {
    for (const e of es) {
      const r = s.results[e.key];
      const id = `t:${e.key}`;
      const hasRows = !!r?.rows && r.rows.length > 0;
      const o: Outcome = r?.outcome ?? (e.skip ? 'skipped' : 'notRun');
      rows.push({ id, depth, kind: 'test', label: e.name, node: { kind: 'test', project: e.project, key: e.key }, outcome: o, counters: emptyCounters(), durationMs: r?.durationMs ?? 0, expandable: hasRows, open: open(id, false), entry: e, keys: [e.key] });
      if (hasRows && open(id, false)) {
        (r?.rows ?? []).slice(0, 300).forEach((row, i) => rows.push({ id: `r:${e.key}#${i}`, depth: depth + 1, kind: 'row', label: row.name, node: { kind: 'test', project: e.project, key: e.key }, outcome: row.outcome, counters: emptyCounters(), durationMs: row.durationMs, expandable: false, open: false, keys: [e.key] }));
      }
    }
  };

  const pushClasses = (es: TestEntry[], depth: number, parentId: string): void => {
    const byCls = new Map<string, TestEntry[]>();
    for (const e of es) byCls.set(e.cls, [...(byCls.get(e.cls) ?? []), e]);
    for (const [cls, list] of [...byCls].sort((a, b) => a[0].localeCompare(b[0]))) {
      const id = `c:${parentId}|${cls}`;
      const { c, keys } = sum(list);
      const o = aggregate(c, isRunning(list));
      const dflt = !!search || o === 'failed' || o === 'running';
      rows.push({ id, depth, kind: 'class', label: shortCls(list[0]), sub: list[0].ns || undefined, node: { kind: 'class', project: list[0].project, cls }, outcome: o, counters: c, durationMs: c.durationMs, expandable: true, open: open(id, dflt), keys });
      if (open(id, dflt)) pushTests(list, depth + 1);
    }
  };

  const all = Object.values(s.projects).sort((a, b) => a.name.localeCompare(b.name));
  if (s.group === 'outcome') {
    const flat = entriesOf(all.flatMap((p) => p.entries));
    for (const o of ORDER) {
      const list = flat.filter((e) => (s.results[e.key]?.outcome ?? (e.skip ? 'skipped' : 'notRun')) === o);
      if (!list.length) continue;
      const id = `o:${o}`;
      const { c, keys } = sum(list);
      rows.push({ id, depth: 0, kind: 'outcome', label: o === 'notRun' ? 'Not run' : o[0].toUpperCase() + o.slice(1), node: { kind: 'outcome', keys }, outcome: o, counters: c, durationMs: c.durationMs, expandable: true, open: open(id, o !== 'passed'), keys });
      if (open(id, o !== 'passed')) pushClasses(list, 1, id);
    }
    return rows;
  }
  if (s.group === 'namespace') {
    const flat = entriesOf(all.flatMap((p) => p.entries));
    const byNs = new Map<string, TestEntry[]>();
    for (const e of flat) byNs.set(e.ns || '(global)', [...(byNs.get(e.ns || '(global)') ?? []), e]);
    for (const [ns, list] of [...byNs].sort((a, b) => a[0].localeCompare(b[0]))) {
      const id = `n:${ns}`;
      const { c, keys } = sum(list);
      const o = aggregate(c, isRunning(list));
      const dflt = true;
      rows.push({ id, depth: 0, kind: 'namespace', label: ns, node: { kind: 'namespace', project: list[0].project, ns: ns === '(global)' ? '' : ns }, outcome: o, counters: c, durationMs: c.durationMs, expandable: true, open: open(id, dflt), keys });
      if (open(id, dflt)) pushClasses(list, 1, id);
    }
    return rows;
  }
  for (const p of all) {
    const list = entriesOf(p.entries);
    if (!list.length && (search || s.filter !== 'all' || s.hidePassed)) continue;
    const id = `p:${p.path}`;
    const { c, keys } = sum(list);
    const o = aggregate(c, isRunning(list));
    rows.push({ id, depth: 0, kind: 'project', label: p.name, sub: p.frameworks.join(', '), node: { kind: 'project', project: p.path }, outcome: o, counters: c, durationMs: c.durationMs, expandable: true, open: open(id, true), tfms: p.tfms.length > 1 ? p.tfms : undefined, keys });
    if (open(id, true)) pushClasses(list, 1, id);
  }
  return rows;
}

export const formatMs = (ms: number): string => (ms <= 0 ? '' : ms < 1000 ? `${Math.round(ms)} ms` : ms < 60000 ? `${(ms / 1000).toFixed(2)} s` : `${Math.floor(ms / 60000)} m ${Math.round((ms % 60000) / 1000)} s`);

export const GROUPS: { id: GroupBy; label: string }[] = [{ id: 'project', label: 'Project' }, { id: 'namespace', label: 'Namespace' }, { id: 'outcome', label: 'Outcome' }];
export const FILTERS: { id: OutcomeFilter; label: string }[] = [{ id: 'all', label: 'All' }, { id: 'failed', label: 'Failed' }, { id: 'passed', label: 'Passed' }, { id: 'skipped', label: 'Skipped' }, { id: 'notRun', label: 'Not run' }];
