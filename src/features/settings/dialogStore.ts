import { create } from 'zustand';
import { getDefinition, getPage, buildTree, type PageNode } from './registry';

interface DialogState {
  open: boolean;
  page: string[];
  focusKey?: string;
  query: string;
  /** Bumped on every open request, so an already open window comes to the front. */
  seq: number;
  show(page: string[], focusKey?: string, query?: string): void;
  close(): void;
}

export const useSettingsDialog = create<DialogState>((set) => ({
  open: false,
  page: ['Appearance & Behavior', 'Appearance'],
  query: '',
  seq: 0,
  show: (page, focusKey, query = '') => set((s) => ({ open: true, page, focusKey, query, seq: s.seq + 1 })),
  close: () => set({ open: false, focusKey: undefined, query: '' }),
}));

const norm = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, '');

function flatten(nodes: PageNode[], out: PageNode[] = []): PageNode[] {
  for (const n of nodes) { out.push(n); flatten(n.children, out); }
  return out;
}

/** Resolves `editor.font`, `Editor ▸ Font` or a setting key (`editor.fontSize`) to a tree path (+ focused key). */
export function resolveDeepLink(arg: string): { page: string[]; focusKey?: string } | null {
  const def = getDefinition(arg);
  if (def) return { page: def.category, focusKey: def.key };
  const tokens = arg.split(/[.▸>/]/).map(norm).filter(Boolean);
  if (tokens.length === 0) return null;
  const nodes = flatten(buildTree());
  let best: PageNode | undefined;
  for (const n of nodes) {
    const path = n.path.map(norm);
    if (path.length < tokens.length) continue;
    const tail = path.slice(path.length - tokens.length);
    if (tail.every((t, i) => t === tokens[i])) { if (!best || n.path.length < best.path.length) best = n; }
  }
  best ??= nodes.find((n) => norm(n.title) === tokens[tokens.length - 1]);
  return best ? { page: best.path } : null;
}

/** Opens the Settings dialog, optionally at a page: `openSettings('editor.font')`. */
export function openSettings(deepLink?: string): void {
  const r = deepLink ? resolveDeepLink(deepLink) : null;
  const st = useSettingsDialog.getState();
  if (r) st.show(r.page, r.focusKey);
  else st.show(getPage(st.page) ? st.page : ['Appearance & Behavior', 'Appearance']);
}
