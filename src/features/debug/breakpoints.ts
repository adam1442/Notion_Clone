import { create } from 'zustand';
import { platformReady } from '@/app/services';
import { useWorkspace } from '@/state/workspace.store';
import { debugPathKey } from './paths';

export interface Breakpoint { id: string; path: string; line: number; enabled: boolean; verified: boolean; message?: string; adapterId?: number; /** Line the user asked for when the adapter bound the breakpoint elsewhere. */ requestedLine?: number; condition?: string; hitCondition?: string; logMessage?: string }
export interface FunctionBreakpoint { id: string; name: string; enabled: boolean; verified: boolean; message?: string; condition?: string; hitCondition?: string }
/** Exception filters chosen by the user. `touched` = the user configured them in this workspace (otherwise settings defaults apply). */
export interface ExceptionConfig { touched: boolean; enabled: Record<string, boolean>; conditions: Record<string, string> }
interface Saved { v: 2; items: Breakpoint[]; functions: FunctionBreakpoint[]; exceptions: ExceptionConfig; muted: boolean }

interface Store {
  items: Breakpoint[]; functions: FunctionBreakpoint[]; exceptions: ExceptionConfig; muted: boolean;
  toggle(path: string, line: number): void;
  /** Returns the id of the breakpoint at path:line, creating it when missing. */
  ensure(path: string, line: number): string;
  update(id: string, changes: Partial<Breakpoint>): void;
  remove(ids: readonly string[]): void;
  clear(): void;
  setAllEnabled(enabled: boolean): void;
  addFunction(name: string): void;
  updateFunction(id: string, changes: Partial<FunctionBreakpoint>): void;
  removeFunctions(ids: readonly string[]): void;
  setException(filter: string, enabled: boolean): void;
  setExceptionCondition(filter: string, condition: string): void;
  setMuted(muted: boolean): void;
  renamePath(from: string, to: string): void;
}
const uid = (): string => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const emptyExceptions = (): ExceptionConfig => ({ touched: false, enabled: {}, conditions: {} });
const make = (path: string, line: number): Breakpoint => ({ id: uid(), path, line, enabled: true, verified: false });

export const useBreakpoints = create<Store>((set, get) => ({
  items: [], functions: [], exceptions: emptyExceptions(), muted: false,
  toggle: (path, line) => set((s) => { const old = s.items.find((b) => debugPathKey(b.path) === debugPathKey(path) && b.line === line); return { items: old ? s.items.filter((b) => b.id !== old.id) : [...s.items, make(path, line)] }; }),
  ensure: (path, line) => {
    const old = get().items.find((b) => debugPathKey(b.path) === debugPathKey(path) && b.line === line);
    if (old) return old.id;
    const created = make(path, line); set((s) => ({ items: [...s.items, created] })); return created.id;
  },
  update: (id, changes) => set((s) => ({ items: s.items.map((b) => b.id === id ? { ...b, ...changes } : b) })),
  remove: (ids) => set((s) => ({ items: s.items.filter((b) => !ids.includes(b.id)) })),
  clear: () => set({ items: [], functions: [] }),
  setAllEnabled: (enabled) => set((s) => ({ items: s.items.map((b) => ({ ...b, enabled, verified: enabled ? b.verified : false })), functions: s.functions.map((f) => ({ ...f, enabled })) })),
  addFunction: (name) => set((s) => s.functions.some((f) => f.name === name) ? s : { functions: [...s.functions, { id: uid(), name, enabled: true, verified: false }] }),
  updateFunction: (id, changes) => set((s) => ({ functions: s.functions.map((f) => f.id === id ? { ...f, ...changes } : f) })),
  removeFunctions: (ids) => set((s) => ({ functions: s.functions.filter((f) => !ids.includes(f.id)) })),
  setException: (filter, enabled) => set((s) => ({ exceptions: { ...s.exceptions, touched: true, enabled: { ...s.exceptions.enabled, [filter]: enabled } } })),
  setExceptionCondition: (filter, condition) => set((s) => ({ exceptions: { ...s.exceptions, touched: true, conditions: { ...s.exceptions.conditions, [filter]: condition } } })),
  setMuted: (muted) => set({ muted }),
  renamePath: (from, to) => set((s) => {
    const k = debugPathKey(from);
    return { items: s.items.map((b) => { const bk = debugPathKey(b.path); return bk === k ? { ...b, path: to, verified: false } : bk.startsWith(`${k}/`) ? { ...b, path: to + b.path.slice(from.length), verified: false } : b; }) };
  }),
}));

let root: string | undefined;
let serial = 0;
let hydrated = false;
let saveTimer: ReturnType<typeof setTimeout> | undefined;
let pendingSave: { dest: string; data: Saved } | undefined;
let writes = Promise.resolve();
let loading = Promise.resolve();
export function breakpointsReady(): Promise<void> { return loading; }
function flush(): void {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = undefined; const pending = pendingSave; pendingSave = undefined;
  if (pending) writes = writes.then(async () => (await platformReady).store.set(pending.dest, pending.data)).catch((e) => console.error('Saving breakpoints failed', e));
}
const legacyKey = (r: string): string => `debug.breakpoints:${debugPathKey(r)}`;
const key = (r: string): string => `debug.bpstate:${debugPathKey(r)}`;
const validLine = (b: Breakpoint): boolean => typeof b.path === 'string' && Number.isInteger(b.line) && b.line > 0;
async function load(next?: string): Promise<void> {
  const generation = ++serial;
  flush();
  root = next; hydrated = false; useBreakpoints.setState({ items: [], functions: [], exceptions: emptyExceptions(), muted: false });
  if (!next) return;
  try {
    const p = await platformReady;
    const saved = await p.store.get<Saved>(key(next));
    const legacy = saved ? undefined : await p.store.get<Breakpoint[]>(legacyKey(next));
    if (generation !== serial) return;
    if (saved && Array.isArray(saved.items)) {
      useBreakpoints.setState({
        items: saved.items.filter(validLine).map((b) => ({ ...b, verified: false, adapterId: undefined, requestedLine: undefined })),
        functions: Array.isArray(saved.functions) ? saved.functions.filter((f) => typeof f.name === 'string').map((f) => ({ ...f, verified: false })) : [],
        exceptions: saved.exceptions && typeof saved.exceptions === 'object' ? { touched: !!saved.exceptions.touched, enabled: saved.exceptions.enabled ?? {}, conditions: saved.exceptions.conditions ?? {} } : emptyExceptions(),
        muted: saved.muted === true,
      });
    } else if (Array.isArray(legacy)) useBreakpoints.setState({ items: legacy.filter(validLine).map((b) => ({ ...b, verified: false, adapterId: undefined, requestedLine: undefined })) });
  } catch (e) { console.error('Loading breakpoints failed', e); } finally { if (generation === serial) hydrated = true; }
}
export function wireBreakpoints(): void {
  useWorkspace.subscribe((s, prev) => { if (s.root !== prev.root) loading = load(s.root); });
  useBreakpoints.subscribe((s) => {
    if (!root || !hydrated) return;
    if (saveTimer) clearTimeout(saveTimer);
    const items = s.items.map(({ verified: _v, adapterId: _a, requestedLine: _r, message: _m, ...b }) => ({ ...b, verified: false }));
    const functions = s.functions.map(({ message: _m, ...f }) => ({ ...f, verified: false }));
    pendingSave = { dest: key(root), data: { v: 2, items, functions, exceptions: s.exceptions, muted: s.muted } };
    saveTimer = setTimeout(flush, 250);
  });
  window.addEventListener('beforeunload', flush);
  loading = load(useWorkspace.getState().root);
}
