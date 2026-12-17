import { create } from 'zustand';
import { persistStore } from '@/state/persist';
import { onDidChangeActions, getAction, listActions, setShortcutResolver } from '../registry';
import { DOUBLE_SHIFT, formatKeybinding, normalizeBinding } from '../keys';
import { KEYMAP_SCHEMES, type KeymapScheme } from '../types';
import { RIDER_KEYMAP } from './schemeRider';
import { VS_KEYMAP } from './schemeVs';
import { VSCODE_KEYMAP } from './schemeVsCode';

/** Overrides are stored as a diff against the scheme tables so upgrades never clobber user changes. */
export interface KeymapOverride { added: string[]; removed: string[] }
export type SchemeOverrides = Record<string, KeymapOverride>;
export interface KeymapFile { version: 1; scheme: KeymapScheme; overrides: Record<KeymapScheme, SchemeOverrides> }

export const SCHEME_TABLES: Record<KeymapScheme, Record<string, string[]>> = { rider: RIDER_KEYMAP, vs: VS_KEYMAP, vscode: VSCODE_KEYMAP };
export const SCHEME_TITLES: Record<KeymapScheme, string> = { rider: 'Rider', vs: 'Visual Studio', vscode: 'VS Code' };
/** Display-only bindings: the browser / Monaco handle them natively, the dispatcher must not intercept. */
export const NATIVE_ACTIONS: ReadonlySet<string> = new Set(['edit.cut', 'edit.copy', 'edit.paste', 'edit.selectAll', 'edit.undo', 'edit.redo']);

const emptyOverrides = (): Record<KeymapScheme, SchemeOverrides> => ({ rider: {}, vs: {}, vscode: {} });

interface KeymapState {
  scheme: KeymapScheme;
  overrides: Record<KeymapScheme, SchemeOverrides>;
  setScheme(s: KeymapScheme): void;
  addBinding(actionId: string, binding: string): void;
  removeBinding(actionId: string, binding: string): void;
  resetAction(actionId: string): void;
  resetAll(): void;
  importFile(f: KeymapFile): void;
}

const uniq = (a: string[]): string[] => Array.from(new Set(a));

export const useKeymap = create<KeymapState>((set) => ({
  scheme: 'rider',
  overrides: emptyOverrides(),
  setScheme: (scheme) => set({ scheme }),
  addBinding: (id, binding) =>
    set((s) => {
      const b = normalizeBinding(binding);
      const cur = s.overrides[s.scheme][id] ?? { added: [], removed: [] };
      const next = { added: uniq([...cur.added, b]), removed: cur.removed.filter((x) => x !== b) };
      return { overrides: { ...s.overrides, [s.scheme]: { ...s.overrides[s.scheme], [id]: next } } };
    }),
  removeBinding: (id, binding) =>
    set((s) => {
      const b = normalizeBinding(binding);
      const cur = s.overrides[s.scheme][id] ?? { added: [], removed: [] };
      const next = { added: cur.added.filter((x) => x !== b), removed: uniq([...cur.removed, b]) };
      return { overrides: { ...s.overrides, [s.scheme]: { ...s.overrides[s.scheme], [id]: next } } };
    }),
  resetAction: (id) =>
    set((s) => {
      const cur = { ...s.overrides[s.scheme] };
      delete cur[id];
      return { overrides: { ...s.overrides, [s.scheme]: cur } };
    }),
  resetAll: () => set((s) => ({ overrides: { ...s.overrides, [s.scheme]: {} } })),
  importFile: (f) => set({ scheme: KEYMAP_SCHEMES.includes(f.scheme) ? f.scheme : 'rider', overrides: { ...emptyOverrides(), ...f.overrides } }),
}));

export function exportKeymap(): KeymapFile {
  const s = useKeymap.getState();
  return { version: 1, scheme: s.scheme, overrides: s.overrides };
}

type Saved = { scheme: KeymapScheme; overrides: Record<KeymapScheme, SchemeOverrides> };
export function hydrateKeymap(): Promise<void> {
  return persistStore<KeymapState, Saved>(
    useKeymap,
    'keymap.overrides',
    (s) => ({ scheme: s.scheme, overrides: s.overrides }),
    (saved) => ({
      scheme: KEYMAP_SCHEMES.includes(saved.scheme) ? saved.scheme : 'rider',
      overrides: { ...emptyOverrides(), ...(saved.overrides ?? {}) },
    }),
  );
}

/** Keys defined by the scheme itself (table → per-scheme keys → legacy defaultKeys), before user overrides. */
export function baseBindings(id: string, scheme: KeymapScheme): string[] {
  const table = SCHEME_TABLES[scheme][id];
  if (table) return table.map(normalizeBinding);
  const a = getAction(id);
  const own = a?.keys?.[scheme];
  if (own) return own.map(normalizeBinding);
  return (a?.defaultKeys ?? []).map(normalizeBinding);
}

export function isFromSchemeTable(id: string, scheme: KeymapScheme): boolean {
  return SCHEME_TABLES[scheme][id] !== undefined || getAction(id)?.keys?.[scheme] !== undefined;
}

/** Effective bindings (scheme + overrides), normalised. */
export function bindingsOf(id: string, scheme: KeymapScheme = useKeymap.getState().scheme): string[] {
  const o = useKeymap.getState().overrides[scheme][id];
  const base = baseBindings(id, scheme);
  if (!o) return base;
  return uniq([...base.filter((b) => !o.removed.includes(b)), ...o.added]);
}

export interface IndexedBinding { id: string; seq: string[]; when?: string }
export interface KeymapIndex { byFirst: Map<string, IndexedBinding[]>; all: IndexedBinding[] }

const seqsClash = (a: string[], b: string[]): boolean => {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return false;
  return true; // equal or one is a prefix of the other
};

let cached: KeymapIndex | null = null;
export const invalidateKeymapIndex = (): void => void (cached = null);
useKeymap.subscribe(invalidateKeymapIndex);
onDidChangeActions(invalidateKeymapIndex);

/** All bindings of the active scheme, indexed by first stroke. Legacy fallbacks never shadow scheme-defined keys (chord prefixes included). */
export function getKeymapIndex(): KeymapIndex {
  if (cached) return cached;
  const scheme = useKeymap.getState().scheme;
  const explicit: IndexedBinding[] = [];
  const fallback: IndexedBinding[] = [];
  for (const a of listActions()) {
    const isExplicit = scheme === 'rider' || isFromSchemeTable(a.id, scheme) || !!useKeymap.getState().overrides[scheme][a.id];
    for (const b of bindingsOf(a.id, scheme)) {
      if (b === DOUBLE_SHIFT) continue;
      (isExplicit ? explicit : fallback).push({ id: a.id, seq: b.split(' '), when: a.when });
    }
  }
  const all = [...explicit, ...fallback.filter((f) => !explicit.some((e) => e.id !== f.id && seqsClash(e.seq, f.seq)))].filter((b) => !NATIVE_ACTIONS.has(b.id));
  const byFirst = new Map<string, IndexedBinding[]>();
  for (const b of all) {
    const list = byFirst.get(b.seq[0]);
    if (list) list.push(b);
    else byFirst.set(b.seq[0], [b]);
  }
  cached = { byFirst, all };
  return cached;
}

/** The action bound to double-shift in the active scheme (Search Everywhere in Rider). */
export function doubleShiftAction(): string | undefined {
  return listActions().find((a) => bindingsOf(a.id).includes(DOUBLE_SHIFT))?.id;
}

export function getKeybindingLabel(id: string): string | undefined {
  const b = bindingsOf(id)[0];
  return b ? formatKeybinding(b) : undefined;
}

export interface KeymapConflict { binding: string; ids: string[]; kind: 'same' | 'prefix' }

/** Conflicts inside one scheme (two actions on the same stroke sequence with overlapping `when`, or a stroke that is a prefix of a chord). */
export function findConflicts(scheme: KeymapScheme = useKeymap.getState().scheme): KeymapConflict[] {
  const prev = useKeymap.getState().scheme;
  const out: KeymapConflict[] = [];
  const entries: IndexedBinding[] = [];
  for (const a of listActions()) {
    const explicit = scheme === 'rider' || isFromSchemeTable(a.id, scheme) || !!useKeymap.getState().overrides[scheme][a.id];
    if (!explicit && prev !== scheme) continue;
    for (const b of bindingsOf(a.id, scheme)) if (b !== DOUBLE_SHIFT && !NATIVE_ACTIONS.has(a.id)) entries.push({ id: a.id, seq: b.split(' '), when: a.when });
  }
  const overlap = (x?: string, y?: string): boolean => !x || !y || x === y;
  for (let i = 0; i < entries.length; i++) {
    for (let j = i + 1; j < entries.length; j++) {
      const a = entries[i];
      const b = entries[j];
      if (a.id === b.id || !overlap(a.when, b.when) || !seqsClash(a.seq, b.seq)) continue;
      const same = a.seq.length === b.seq.length;
      const key = (same ? a.seq : a.seq.length < b.seq.length ? a.seq : b.seq).join(' ');
      const prior = out.find((c) => c.binding === key && c.kind === (same ? 'same' : 'prefix'));
      if (prior) prior.ids = uniq([...prior.ids, a.id, b.id]);
      else out.push({ binding: key, ids: [a.id, b.id], kind: same ? 'same' : 'prefix' });
    }
  }
  return out;
}

setShortcutResolver(getKeybindingLabel);
