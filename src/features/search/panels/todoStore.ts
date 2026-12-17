import { create } from 'zustand';
import { platform } from '@/app/services';
import { docEvents, getDocState } from '@/features/editor/service/documents';
import { useSettings } from '@/state/settings.store';
import { useWorkspace } from '@/state/workspace.store';
import { relative } from '@/platform/path';
import { readLines } from '../PreviewPane';
import type { FGroup } from '../find/findStore';
import { trimPreview } from '../find/pattern';

export const TODO_DEFAULTS = { patterns: 'TODO|FIXME|HACK|BUG', include: '*.cs,*.razor,*.cshtml,*.xaml,*.md,*.ts,*.js' };
/** Setting definitions for agent 8's Settings UI. */
export const TODO_SETTING_DEFS = [
  { key: 'search.todoPatterns', title: 'TODO patterns (regex alternatives)', type: 'string', default: TODO_DEFAULTS.patterns },
  { key: 'search.todoFiles', title: 'TODO file mask', type: 'string', default: TODO_DEFAULTS.include },
] as const;

const setting = (k: string, d: string): string => { const v = useSettings.getState().values[k]; return typeof v === 'string' && v ? v : d; };

interface TodoState { groups: FGroup[]; version: number; status: 'idle' | 'running' | 'done'; count: number; scan(): void; collapse(path: string): void }
let ctl: AbortController | null = null;

const regexFor = (): RegExp => new RegExp(`\\b(?:${setting('search.todoPatterns', TODO_DEFAULTS.patterns)})\\b.*`, 'u');

export const useTodos = create<TodoState>((set, get) => ({
  groups: [], version: 0, status: 'idle', count: 0,
  collapse: (path) => set((s) => ({ groups: s.groups.map((g) => (g.path === path ? { ...g, collapsed: !g.collapsed } : g)), version: s.version + 1 })),
  scan: () => {
    const root = useWorkspace.getState().root;
    ctl?.abort();
    if (!root) return set({ groups: [], count: 0, status: 'idle' });
    const mine = new AbortController();
    ctl = mine;
    const map = new Map<string, FGroup>();
    set({ status: 'running', groups: [], count: 0 });
    const mask = setting('search.todoFiles', TODO_DEFAULTS.include).split(',').map((m) => `**/${m.trim()}`);
    void (async () => {
      let n = 0;
      let last = 0;
      const flush = (): void => set((s) => ({ groups: Array.from(map.values()), count: n, version: s.version + 1 }));
      try {
        for await (const batch of platform().search.findInFiles({ root, pattern: `\\b(?:${setting('search.todoPatterns', TODO_DEFAULTS.patterns)})\\b.*`, isRegex: true, caseSensitive: true, wholeWord: false, include: mask, respectGitignore: true, maxResults: 5000 }, mine.signal)) {
          if (mine.signal.aborted) return;
          for (const m of batch) {
            let g = map.get(m.path);
            if (!g) map.set(m.path, (g = { path: m.path, rel: relative(root, m.path), matches: [], collapsed: false, excluded: false }));
            const t = trimPreview(m.preview, m.column, m.length, 200);
            g.matches.push({ line: m.line, col: m.column, len: t.len, text: t.text, start: t.start, excluded: false });
            n++;
          }
          if (performance.now() - last > 150) { last = performance.now(); flush(); }
        }
      } finally {
        if (!mine.signal.aborted) { flush(); set({ status: 'done' }); }
      }
    })();
    void get;
  },
}));

/** Rescans a single saved file and patches its group (incremental update). */
async function rescanFile(path: string): Promise<void> {
  const root = useWorkspace.getState().root;
  if (!root || useTodos.getState().status === 'idle') return;
  const re = regexFor();
  const lines = await readLines(path).catch(() => [] as string[]);
  const g: FGroup = { path, rel: relative(root, path), matches: [], collapsed: false, excluded: false };
  lines.forEach((l, i) => { const m = re.exec(l); if (m) { const t = trimPreview(l, m.index + 1, m[0].length, 200); g.matches.push({ line: i + 1, col: m.index + 1, len: t.len, text: t.text, start: t.start, excluded: false }); } });
  useTodos.setState((s) => {
    const rest = s.groups.filter((x) => x.path !== path);
    const groups = g.matches.length ? [...rest, g].sort((a, b) => a.rel.localeCompare(b.rel)) : rest;
    return { groups, count: groups.reduce((n, x) => n + x.matches.length, 0), version: s.version + 1 };
  });
}

export function installTodoWatcher(): () => void {
  const sub = docEvents.dirtyChanged.event((doc) => { if (!getDocState(doc.path)?.dirty) void rescanFile(doc.path); });
  const ws = useWorkspace.subscribe((s, p) => { if (s.root !== p.root) { ctl?.abort(); useTodos.setState({ groups: [], count: 0, status: 'idle', version: useTodos.getState().version + 1 }); } });
  return () => { sub(); ws(); };
}
