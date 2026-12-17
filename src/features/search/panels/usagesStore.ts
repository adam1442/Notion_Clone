import { create } from 'zustand';
import { LspService } from '@/features/lsp/service';
import { fileIndex } from '@/features/project/fileIndex';
import { useLayout } from '@/state/layout.store';
import { useWorkspace } from '@/state/workspace.store';
import { dirname, relative } from '@/platform/path';
import { notify } from '@/state/notifications.store';
import { readLines } from '../PreviewPane';
import { useFind, type FGroup } from '../find/findStore';
import { trimPreview } from '../find/pattern';

export interface UsageOrigin { path: string; line: number; column: number; name: string }
interface UsagesState {
  origin: UsageOrigin | null;
  status: 'idle' | 'running' | 'done';
  all: FGroup[];
  groups: FGroup[];
  count: number;
  version: number;
  byProject: boolean;
  byFile: boolean;
  includeDecl: boolean;
  scope: 'solution' | 'project';
  collapsedProjects: ReadonlySet<string>;
  set(p: Partial<Pick<UsagesState, 'byProject' | 'byFile' | 'includeDecl' | 'scope'>>): void;
  toggleProject(name: string): void;
  toggleGroup(path: string): void;
  rerun(): void;
  openInFindWindow(): void;
}

let projDirs: Map<string, string> | null = null;
let projFor: unknown = null;
function projectOf(path: string): string {
  const files = fileIndex.files();
  if (!projDirs || projFor !== files) {
    projFor = files;
    projDirs = new Map();
    for (const f of files) if (f.endsWith('.csproj')) projDirs.set(fileIndex.absolute(dirname(f) === '.' ? '' : dirname(f)).replace(/\/$/, ''), f.slice(f.lastIndexOf('/') + 1).replace(/\.csproj$/, ''));
  }
  let d = dirname(path);
  for (let i = 0; i < 40 && d; i++) {
    const hit = projDirs.get(d.replace(/\/$/, ''));
    if (hit) return hit;
    const up = dirname(d);
    if (up === d) break;
    d = up;
  }
  return '(no project)';
}

let run = 0;
export const useUsages = create<UsagesState>((set, get) => {
  const refilter = (): void => {
    const s = get();
    const originProj = s.origin ? projectOf(s.origin.path) : '';
    const groups = s.all.filter((g) => s.scope === 'solution' || g.project === originProj).map((g) => ({ ...g, project: s.byProject ? g.project : undefined }));
    set({ groups, count: groups.reduce((n, g) => n + g.matches.length, 0), version: s.version + 1 });
  };
  return {
    origin: null, status: 'idle', all: [], groups: [], count: 0, version: 0, byProject: true, byFile: true, includeDecl: false, scope: 'solution', collapsedProjects: new Set(),
    set: (p) => { set(p); if ('includeDecl' in p) get().rerun(); else refilter(); },
    toggleProject: (name) => set((s) => { const n = new Set(s.collapsedProjects); if (n.has(name)) n.delete(name); else n.add(name); return { collapsedProjects: n, version: s.version + 1 }; }),
    toggleGroup: (path) => set((s) => ({ groups: s.groups.map((g) => (g.path === path ? { ...g, collapsed: !g.collapsed } : g)), version: s.version + 1 })),
    rerun: () => { const o = get().origin; if (o) void findUsages(o); },
    openInFindWindow: () => {
      const s = get();
      useFind.setState({ groups: s.groups.map((g) => ({ ...g, project: undefined })), total: s.count, fileCount: s.groups.length, status: 'done', version: useFind.getState().version + 1, opts: { ...useFind.getState().opts, pattern: s.origin?.name ?? '' } });
      useLayout.getState().showToolWindow('find');
    },
  };
});

export async function findUsages(origin: UsageOrigin): Promise<void> {
  const my = ++run;
  useLayout.getState().showToolWindow('usages');
  useUsages.setState({ origin, status: 'running', all: [], groups: [], count: 0 });
  const root = useWorkspace.getState().root ?? '';
  try {
    const locs = await LspService.findReferences(origin.path, { line: origin.line, column: origin.column }, useUsages.getState().includeDecl);
    if (my !== run) return;
    const byPath = new Map<string, FGroup>();
    for (const l of locs.slice(0, 5000)) {
      const lines = await readLines(l.path).catch(() => [] as string[]);
      let g = byPath.get(l.path);
      if (!g) byPath.set(l.path, (g = { path: l.path, rel: root ? relative(root, l.path) : l.path, matches: [], collapsed: false, excluded: false, project: projectOf(l.path) }));
      const text = lines[l.startLine - 1] ?? '';
      const len = l.endLine === l.startLine ? l.endColumn - l.startColumn : origin.name.length;
      const t = trimPreview(text, l.startColumn, len);
      g.matches.push({ line: l.startLine, col: l.startColumn, len: t.len, text: t.text, start: t.start, excluded: false });
    }
    const all = [...byPath.values()].sort((a, b) => (a.project ?? '').localeCompare(b.project ?? '') || a.rel.localeCompare(b.rel));
    all.forEach((g) => g.matches.sort((a, b) => a.line - b.line));
    useUsages.setState({ all, status: 'done' });
    useUsages.getState().set({});
    if (locs.length === 0) notify({ kind: 'info', title: 'Find Usages', message: `No usages of “${origin.name}” found.`, timeoutMs: 3000 });
  } catch (e) {
    if (my === run) {
      useUsages.setState({ status: 'done' });
      notify({ kind: 'error', title: 'Find Usages failed', message: e instanceof Error ? e.message : String(e) });
    }
  }
}
