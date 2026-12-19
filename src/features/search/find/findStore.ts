import { create } from 'zustand';
import { getSetting, onDidChange } from '@/features/settings/api';
import { platform } from '@/app/services';
import { matchesAny } from '@/platform/glob';
import { relative } from '@/platform/path';
import type { SearchMatch } from '@/platform/types';
import { listDocs } from '@/features/editor/service/documents';
import { useWorkspace } from '@/state/workspace.store';
import { dirname } from '@/platform/path';
import { EditorService } from '@/features/editor/service/EditorService';
import { projectService } from '@/features/project/projectService';
import { searchLimits } from '../settings';
import { findMultiline } from '@/platform/multiline';
import { DEFAULT_FIND, buildRegex, isMultiline, parseMask, toSearchQuery, trimPreview, type FindOptions } from './pattern';

export interface FMatch { line: number; col: number; len: number; text: string; start: number; excluded: boolean }
export interface FGroup { path: string; rel: string; matches: FMatch[]; collapsed: boolean; excluded: boolean; project?: string }
export type FindStatus = 'idle' | 'running' | 'done' | 'capped' | 'error';
export interface FindSel { path: string; line: number; col: number; len: number }

interface FindState {
  opts: FindOptions;
  status: FindStatus;
  groups: FGroup[];
  total: number;
  fileCount: number;
  error?: string;
  ms: number;
  version: number;
  sel: FindSel | null;
  setOpts(p: Partial<FindOptions>): void;
  setSel(s: FindSel | null): void;
  toggleGroup(path: string): void;
  collapseAll(v: boolean): void;
  setGroupExcluded(path: string, v: boolean): void;
  setMatchExcluded(path: string, line: number, col: number, v: boolean): void;
  run(): void;
  cancel(): void;
  clear(): void;
}

let ctl: AbortController | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
const FLUSH_MS = 100;

/** Open (and optionally modified) editor models are searched in memory, so unsaved text is found too. */
async function* localSearch(o: FindOptions, signal: AbortSignal): AsyncIterable<SearchMatch[]> {
  const re = buildRegex(o);
  if ('error' in re) return;
  const root = useWorkspace.getState().root ?? '';
  const { include, exclude } = parseMask(o.mask);
  for (const d of listDocs()) {
    if (signal.aborted) return;
    if (o.scope === 'modified' && !(await import('@/features/editor/service/documents')).getDocState(d.path)?.dirty) continue;
    const rel = root ? relative(root, d.path) : d.path;
    if ((include.length && !matchesAny(rel, include)) || matchesAny(rel, exclude)) continue;
    if (isMultiline(o)) {
      const hits = findMultiline(d.model.getValue(), re, o.maxResults).map((h): SearchMatch => ({ path: d.path, ...h }));
      if (hits.length) yield hits;
      continue;
    }
    const out: SearchMatch[] = [];
    const lines = d.model.getLinesContent();
    for (let i = 0; i < lines.length && out.length < o.maxResults; i++) {
      re.lastIndex = 0;
      for (let m = re.exec(lines[i]); m; m = re.exec(lines[i])) {
        if (m[0].length === 0) { re.lastIndex++; continue; }
        out.push({ path: d.path, line: i + 1, column: m.index + 1, length: m[0].length, preview: lines[i].slice(0, 400) });
      }
    }
    if (out.length) yield out;
  }
}

/**
 * Query root of a search. “Project Files” = the folder of the project that owns the active file (falls back to the
 * workspace root when no project is known); every other scope searches the workspace root (or its own directory).
 */
export function searchRoot(o: FindOptions, workspaceRoot: string | null | undefined): string {
  if (o.scope === 'project') {
    const active = EditorService.activePath;
    const project = active ? projectService.getProjectForFile(active) : undefined;
    if (project) return dirname(project.path);
  }
  return workspaceRoot ?? '';
}

export const useFind = create<FindState>((set, get) => ({
  opts: { ...DEFAULT_FIND, persian: getSetting<boolean>('search.persianVariants') },
  status: 'idle',
  groups: [],
  total: 0,
  fileCount: 0,
  ms: 0,
  version: 0,
  sel: null,
  setOpts: (p) => set((s) => ({ opts: { ...s.opts, ...p } })),
  setSel: (sel) => set({ sel }),
  toggleGroup: (path) => set((s) => ({ groups: s.groups.map((g) => (g.path === path ? { ...g, collapsed: !g.collapsed } : g)), version: s.version + 1 })),
  collapseAll: (v) => set((s) => ({ groups: s.groups.map((g) => ({ ...g, collapsed: v })), version: s.version + 1 })),
  setGroupExcluded: (path, v) => set((s) => ({ groups: s.groups.map((g) => (g.path === path ? { ...g, excluded: v } : g)), version: s.version + 1 })),
  setMatchExcluded: (path, line, col, v) =>
    set((s) => ({ groups: s.groups.map((g) => (g.path !== path ? g : { ...g, matches: g.matches.map((m) => (m.line === line && m.col === col ? { ...m, excluded: v } : m)) })), version: s.version + 1 })),
  cancel: () => {
    ctl?.abort();
    if (timer) clearTimeout(timer);
    timer = null;
    if (get().status === 'running') set({ status: 'done' });
  },
  clear: () => {
    get().cancel();
    set({ groups: [], total: 0, fileCount: 0, status: 'idle', error: undefined, sel: null, version: get().version + 1 });
  },
  run: () => {
    const o = { ...get().opts, ...searchLimits() };
    ctl?.abort();
    if (timer) clearTimeout(timer);
    if (!o.pattern) return get().clear();
    const re = buildRegex(o);
    if ('error' in re) return set({ status: 'error', error: re.error, groups: [], total: 0, fileCount: 0 });
    const root = useWorkspace.getState().root;
    const local = o.scope === 'open' || o.scope === 'modified';
    if (!root && !local) return set({ status: 'error', error: 'Open a workspace first.', groups: [], total: 0, fileCount: 0 });
    const mine = new AbortController();
    ctl = mine;
    const map = new Map<string, FGroup>();
    let total = 0;
    const t0 = performance.now();
    let dirty = false;
    set({ status: 'running', error: undefined, groups: [], total: 0, fileCount: 0, sel: null, version: get().version + 1 });
    const flush = (): void => {
      timer = null;
      if (!dirty || mine.signal.aborted) return;
      dirty = false;
      set((s) => ({ groups: Array.from(map.values()), total, fileCount: map.size, ms: performance.now() - t0, version: s.version + 1 }));
    };
    void (async () => {
      try {
        const src = local ? localSearch(o, mine.signal) : platform().search.findInFiles(toSearchQuery(o, searchRoot(o, root), o.maxResults), mine.signal);
        for await (const batch of src) {
          if (mine.signal.aborted) return;
          for (const m of batch) {
            if (total >= o.maxResults) break;
            let g = map.get(m.path);
            if (!g) map.set(m.path, (g = { path: m.path, rel: root ? relative(root, m.path) : m.path, matches: [], collapsed: false, excluded: false }));
            const t = trimPreview(m.preview, m.column, m.length);
            g.matches.push({ line: m.line, col: m.column, len: m.length, text: t.text, start: t.start, excluded: false });
            total++;
          }
          dirty = true;
          timer ??= setTimeout(flush, FLUSH_MS);
          if (total >= o.maxResults) break;
        }
        if (mine.signal.aborted) return;
        dirty = true;
        flush();
        set({ status: total >= o.maxResults ? 'capped' : 'done', ms: performance.now() - t0 });
      } catch (e) {
        if (!mine.signal.aborted) set({ status: 'error', error: e instanceof Error ? e.message : String(e) });
      }
    })();
  },
}));

/** The Settings ▸ Tools ▸ Search default follows live changes (also fires when persisted settings hydrate). */
onDidChange('search.persianVariants', (v) => useFind.setState((st) => ({ opts: { ...st.opts, persian: v === true } })));
