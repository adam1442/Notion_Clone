import { create } from 'zustand';
import { platformReady } from '@/app/services';
import { useWorkspace } from '@/state/workspace.store';
import { debugPathKey } from './paths';
import { evaluate, isCancelled } from './evalService';
import { useDebug, type EvalResult } from './state';

export interface Watch { id: string; expr: string; result?: EvalResult; error?: string; loading?: boolean }
interface Store {
  items: Watch[];
  add(expr: string): void;
  remove(id: string): void;
  edit(id: string, expr: string): void;
  move(id: string, delta: -1 | 1): void;
  clearAll(): void;
}
const uid = (): string => `w${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
export const useWatches = create<Store>((set) => ({
  items: [],
  add: (expr) => { const e = expr.trim(); if (!e) return; const id = uid(); set((s) => ({ items: [...s.items, { id, expr: e }] })); void refreshWatch(id); },
  remove: (id) => set((s) => ({ items: s.items.filter((w) => w.id !== id) })),
  edit: (id, expr) => { const e = expr.trim(); if (!e) return useWatches.getState().remove(id); set((s) => ({ items: s.items.map((w) => w.id === id ? { id, expr: e } : w) })); void refreshWatch(id); },
  move: (id, delta) => set((s) => { const i = s.items.findIndex((w) => w.id === id); const j = i + delta; if (i < 0 || j < 0 || j >= s.items.length) return s; const items = [...s.items]; [items[i], items[j]] = [items[j]!, items[i]!]; return { items }; }),
  clearAll: () => set({ items: [] }),
}));
const patch = (id: string, changes: Partial<Watch>): void => useWatches.setState((s) => ({ items: s.items.map((w) => w.id === id ? { ...w, ...changes } : w) }));

/** Evaluates one watch (context `watch`) against the selected frame; errors stay on the row. */
export async function refreshWatch(id: string): Promise<void> {
  const w = useWatches.getState().items.find((x) => x.id === id); if (!w) return;
  if (useDebug.getState().status !== 'paused') { patch(id, { result: undefined, error: undefined, loading: false }); return; }
  patch(id, { loading: true });
  try { patch(id, { result: await evaluate(w.expr, 'watch', `watch:${id}`), error: undefined, loading: false }); }
  catch (e) { if (!isCancelled(e)) patch(id, { result: undefined, error: e instanceof Error ? e.message : String(e), loading: false }); }
}
export const refreshAllWatches = (): Promise<void> => Promise.all(useWatches.getState().items.map((w) => refreshWatch(w.id))).then(() => undefined);

const key = (root: string): string => `debug.watches:${debugPathKey(root)}`;
let loadedFor: string | undefined;
let serial = 0;
async function load(root?: string): Promise<void> {
  const n = ++serial; loadedFor = undefined; useWatches.setState({ items: [] });
  if (!root) return;
  try {
    const saved = (await platformReady).store.get<string[]>(key(root)); const list = await saved;
    if (n === serial && Array.isArray(list)) useWatches.setState({ items: list.filter((x) => typeof x === 'string').map((expr) => ({ id: uid(), expr })) });
  } catch (e) { console.error('Loading watches failed', e); } finally { if (n === serial) loadedFor = root; }
}
export function wireWatches(): void {
  void load(useWorkspace.getState().root);
  useWorkspace.subscribe((s, prev) => { if (s.root !== prev.root) void load(s.root); });
  let lastExprs = '';
  useWatches.subscribe((s) => {
    const exprs = JSON.stringify(s.items.map((w) => w.expr)); if (exprs === lastExprs) return; lastExprs = exprs;
    const root = loadedFor; if (root) void platformReady.then((p) => p.store.set(key(root), s.items.map((w) => w.expr)));
  });
  // Re-evaluate on every stop / frame switch; drop values as soon as the debuggee runs again.
  useDebug.subscribe((s, prev) => {
    if (s.status === 'paused' && (s.epoch !== prev.epoch || prev.status !== 'paused') && s.frameId !== undefined) void refreshAllWatches();
    else if (s.status !== 'paused' && prev.status === 'paused') useWatches.setState((w) => ({ items: w.items.map((x) => ({ id: x.id, expr: x.expr })) }));
  });
}
