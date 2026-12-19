import { create } from 'zustand';
import { platformReady } from '@/app/services';
import { debounce } from '@/core/async';
import { normalizeKey } from '@/platform/path';
import { registerFlush } from '@/state/persist';
import { useWorkspace } from '@/state/workspace.store';

export const MAX_BOOKMARKS = 500;
export const DEFAULT_LIST = 'Default';

export interface Bookmark {
  id: string;
  path: string;
  /** 1-based line; 0 = whole-file bookmark. */
  line: number;
  /** Mnemonic 0–9 (unique per workspace). */
  number?: number;
  description: string;
  /** Trimmed text of the line when the bookmark was last seen (for the tool window / Search Everywhere). */
  preview: string;
  list: string;
}

interface Saved { v: 1; items: Bookmark[] }
export type ToggleResult = 'added' | 'removed' | 'full';

interface State {
  items: Bookmark[];
  /** Bookmark whose description is being edited in the tool window. */
  editingId: string | null;
  setEditing(id: string | null): void;
  toggle(path: string, line: number, preview: string): ToggleResult;
  setNumber(path: string, line: number, n: number, preview: string): ToggleResult | 'numbered';
  setDescription(id: string, description: string): void;
  remove(id: string): void;
  clear(): void;
  updateLine(id: string, line: number, preview: string): void;
  /** Moves `id` before `beforeId` (or to the end) and puts it in `list`. */
  move(id: string, beforeId: string | null, list?: string): void;
  renamePath(from: string, to: string): void;
}

const uid = (): string => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
export const samePath = (a: string, b: string): boolean => normalizeKey(a) === normalizeKey(b);
const make = (path: string, line: number, preview: string): Bookmark => ({ id: uid(), path, line, description: '', preview, list: DEFAULT_LIST });

export const useBookmarks = create<State>((set, get) => ({
  items: [],
  editingId: null,
  setEditing: (editingId) => set({ editingId }),
  toggle: (path, line, preview) => {
    const old = get().items.find((b) => b.line === line && samePath(b.path, path));
    if (old) { set((s) => ({ items: s.items.filter((b) => b.id !== old.id) })); return 'removed'; }
    if (get().items.length >= MAX_BOOKMARKS) return 'full';
    set((s) => ({ items: [...s.items, make(path, line, preview)] }));
    return 'added';
  },
  setNumber: (path, line, n, preview) => {
    const old = get().items.find((b) => b.line === line && samePath(b.path, path));
    if (!old && get().items.length >= MAX_BOOKMARKS) return 'full';
    set((s) => {
      const cleared = s.items.map((b) => (b.number === n ? { ...b, number: undefined } : b));
      return { items: old ? cleared.map((b) => (b.id === old.id ? { ...b, number: n } : b)) : [...cleared, { ...make(path, line, preview), number: n }] };
    });
    return old ? 'numbered' : 'added';
  },
  setDescription: (id, description) => set((s) => ({ items: s.items.map((b) => (b.id === id ? { ...b, description } : b)) })),
  remove: (id) => set((s) => ({ items: s.items.filter((b) => b.id !== id) })),
  clear: () => set({ items: [] }),
  updateLine: (id, line, preview) => set((s) => ({ items: s.items.map((b) => (b.id === id ? { ...b, line, preview } : b)) })),
  move: (id, beforeId, list) => set((s) => {
    const it = s.items.find((b) => b.id === id);
    if (!it || id === beforeId) return s;
    const rest = s.items.filter((b) => b.id !== id);
    const moved = { ...it, list: list ?? it.list };
    const at = beforeId ? rest.findIndex((b) => b.id === beforeId) : -1;
    if (at < 0) return { items: [...rest, moved] };
    return { items: [...rest.slice(0, at), moved, ...rest.slice(at)] };
  }),
  renamePath: (from, to) => set((s) => {
    const k = normalizeKey(from);
    let changed = false;
    const items = s.items.map((b) => {
      const bk = normalizeKey(b.path);
      if (bk === k) { changed = true; return { ...b, path: to }; }
      if (bk.startsWith(`${k}/`)) { changed = true; return { ...b, path: to + b.path.slice(from.length) }; }
      return b;
    });
    return changed ? { items } : s;
  }),
}));

// ---- persistence (per workspace root; debounced; flushed on unload) -------------------------------------------------------------
const keyOf = (root: string | undefined): string => `bookmarks:v1:${root ? normalizeKey(root) : '(none)'}`;
let hydrated = false;
let seq = 0;
let currentKey = keyOf(undefined);

const sanitize = (raw: unknown): Bookmark[] => {
  const arr = (raw as Saved | undefined)?.items;
  if (!Array.isArray(arr)) return [];
  return arr.filter((b) => b && typeof b.path === 'string' && Number.isInteger(b.line) && b.line >= 0).slice(0, MAX_BOOKMARKS).map((b) => ({
    id: typeof b.id === 'string' ? b.id : uid(), path: b.path, line: b.line,
    number: Number.isInteger(b.number) && b.number! >= 0 && b.number! <= 9 ? b.number : undefined,
    description: typeof b.description === 'string' ? b.description : '', preview: typeof b.preview === 'string' ? b.preview : '', list: typeof b.list === 'string' && b.list ? b.list : DEFAULT_LIST,
  }));
};

async function load(root: string | undefined): Promise<void> {
  const mine = ++seq;
  hydrated = false;
  currentKey = keyOf(root);
  useBookmarks.setState({ items: [] });
  try {
    const saved = await (await platformReady).store.get<Saved>(currentKey);
    if (mine !== seq) return;
    useBookmarks.setState({ items: sanitize(saved) });
    hydrated = true;
  } catch (e) { console.warn('[bookmarks] load failed — saving stays disabled so stored data is not overwritten', e); }
}

const save = debounce(() => {
  if (!hydrated) return;
  const key = currentKey;
  const data: Saved = { v: 1, items: useBookmarks.getState().items };
  void platformReady.then((p) => p.store.set(key, data)).catch((e) => console.warn('[bookmarks] save failed', e));
}, 600);

export function wireBookmarkPersistence(): void {
  registerFlush(() => save.flush());
  useBookmarks.subscribe((s, prev) => { if (s.items !== prev.items) save(); });
  useWorkspace.subscribe((s, prev) => { if (s.root !== prev.root) { save.flush(); void load(s.root); } });
  void load(useWorkspace.getState().root);
}
