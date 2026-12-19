import { chunkClauses, classClause, joinClauses, namespaceClause, testClause } from './filter';
import { allEntries, failedKeys, useTests } from './store';
import { owningTestProject } from './staticDiscovery';
import type { RunScope, TestEntry } from './types';

/** Reference to a tree node (also used by editor lenses and run configurations). */
export interface NodeRef {
  kind: 'project' | 'namespace' | 'class' | 'test' | 'outcome';
  project?: string;
  ns?: string;
  cls?: string;
  key?: string;
  keys?: string[];
}

const MAX_FILTER = 6000;

/** Entries → scopes (one per project; long selections are split to stay under the command-line limit). */
export function scopesForEntries(entries: readonly TestEntry[], label: string): RunScope[] {
  const byProject = new Map<string, TestEntry[]>();
  for (const e of entries) {
    const l = byProject.get(e.project) ?? [];
    l.push(e);
    byProject.set(e.project, l);
  }
  const state = useTests.getState();
  const out: RunScope[] = [];
  for (const [project, list] of byProject) {
    const total = state.projects[project]?.entries.length ?? 0;
    if (list.length === total && total > 0) {
      out.push({ project, ids: [], label });
      continue;
    }
    let cur: TestEntry[] = [];
    let len = 0;
    const flush = (): void => {
      if (cur.length) out.push({ project, filter: joinClauses(cur.map(testClause)), ids: cur.map((e) => e.key), label });
      cur = [];
      len = 0;
    };
    for (const e of list) {
      const c = testClause(e).length + 1;
      if (cur.length && len + c > MAX_FILTER) flush();
      cur.push(e);
      len += c;
    }
    flush();
  }
  return out;
}

export const scopesForKeys = (keys: readonly string[], label: string): RunScope[] => {
  const set = new Set(keys);
  return scopesForEntries(allEntries(useTests.getState()).filter((e) => set.has(e.key)), label);
};

export function scopeForProject(project: string): RunScope[] {
  const p = useTests.getState().projects[project];
  return p ? [{ project, ids: [], label: p.name }] : [];
}

export function scopesForNode(n: NodeRef): RunScope[] {
  const s = useTests.getState();
  const p = n.project ? s.projects[n.project] : undefined;
  switch (n.kind) {
    case 'project':
      return n.project ? scopeForProject(n.project) : [];
    case 'namespace':
      return p && n.ns ? [{ project: p.path, filter: namespaceClause(n.ns), ids: p.entries.filter((e) => e.ns === n.ns || e.ns.startsWith(`${n.ns}.`)).map((e) => e.key), label: n.ns }] : [];
    case 'class':
      return p && n.cls ? [{ project: p.path, filter: classClause(n.cls), ids: p.entries.filter((e) => e.cls === n.cls || e.cls.startsWith(`${n.cls}+`)).map((e) => e.key), label: n.cls.split('.').pop() ?? n.cls }] : [];
    case 'test':
      return n.key ? scopesForKeys([n.key], n.key.slice(n.key.indexOf('::') + 2).split('.').pop() ?? 'test') : [];
    case 'outcome':
      return scopesForKeys(n.keys ?? [], 'selection');
  }
}

export const scopesAll = (): RunScope[] => Object.keys(useTests.getState().projects).flatMap(scopeForProject);

export function scopesFailed(): RunScope[] {
  return scopesForKeys(failedKeys(), 'failed tests');
}

export function scopesForFile(path: string): RunScope[] {
  const f = path.replace(/\\/g, '/').toLowerCase();
  const entries = allEntries(useTests.getState()).filter((e) => e.file && e.file.replace(/\\/g, '/').toLowerCase() === f);
  return scopesForEntries(entries, 'file');
}

/** Test at the caret (method), else its class, else the whole file. */
export function scopesAtCaret(path: string, line: number): { scopes: RunScope[]; what: 'test' | 'class' | 'file' } | null {
  const s = useTests.getState();
  const proj = owningTestProject(s.projects, path);
  if (!proj) return null;
  const f = path.replace(/\\/g, '/').toLowerCase();
  const inFile = proj.entries.filter((e) => e.file && e.file.replace(/\\/g, '/').toLowerCase() === f).sort((a, b) => (a.line ?? 0) - (b.line ?? 0));
  if (!inFile.length) return null;
  const before = [...inFile].reverse().find((e) => (e.line ?? 0) <= line);
  if (before) {
    const next = inFile.find((e) => (e.line ?? 0) > line && e.cls === before.cls);
    const loc = proj.classes[before.cls];
    // Between methods of the same class and below the first test: the caret belongs to the preceding method.
    if (!next || (next.line ?? 0) - line > 0) return { scopes: scopesForNode({ kind: 'test', project: proj.path, key: before.key }), what: 'test' };
    void loc;
  }
  const first = inFile[0];
  const cl = proj.classes[first.cls];
  if (cl && Math.abs(cl.line - line) <= 1) return { scopes: scopesForNode({ kind: 'class', project: proj.path, cls: first.cls }), what: 'class' };
  return { scopes: scopesForFile(path), what: 'file' };
}

export { chunkClauses };
