import { create } from 'zustand';
import { toDisposable } from '@/core/disposable';
import { track } from '@/core/registrationScope';
import type { Disposable } from '@/platform/types';
import type { SettingDefinition, SettingsPageDefinition } from './types';
import { pathKey } from './types';

/** Top-level order of the tree (anything else is appended alphabetically). */
export const TOP_LEVEL_ORDER = ['Appearance & Behavior', 'Keymap', 'Editor', 'Build, Execution, Deployment', 'Languages & Frameworks', 'Version Control', 'Tools', 'Plugins', 'Security', 'Advanced'];

const defs = new Map<string, SettingDefinition>();
const pages = new Map<string, SettingsPageDefinition>();

interface RegistryState { version: number }
export const useSettingsRegistry = create<RegistryState>(() => ({ version: 0 }));
const bump = (): void => useSettingsRegistry.setState((s) => ({ version: s.version + 1 }));

/** Called from every feature's `register.ts`. Idempotent by key (the last registration wins). */
export function registerSettings(list: readonly SettingDefinition[]): Disposable {
  for (const d of list) defs.set(d.key, d);
  bump();
  return track(
    toDisposable(() => {
      // Only remove definitions that are still ours (a later registration of the same key wins).
      for (const d of list) if (defs.get(d.key) === d) defs.delete(d.key);
      bump();
    }),
  );
}

/** Removes definitions again (plugin settings disappear when the plugin is disabled). Stored values are kept. */
export function unregisterSettings(keys: readonly string[]): void {
  for (const k of keys) defs.delete(k);
  bump();
}

export function registerSettingsPage(p: SettingsPageDefinition): Disposable {
  pages.set(pathKey(p.path), p);
  bump();
  return track(
    toDisposable(() => {
      if (pages.get(pathKey(p.path)) === p) pages.delete(pathKey(p.path));
      bump();
    }),
  );
}

export const getDefinition = (key: string): SettingDefinition | undefined => defs.get(key);
export const listDefinitions = (): SettingDefinition[] => Array.from(defs.values());
export const listPages = (): SettingsPageDefinition[] => Array.from(pages.values());
export const getPage = (path: readonly string[]): SettingsPageDefinition | undefined => pages.get(pathKey(path));

export interface PageNode { id: string; path: string[]; title: string; children: PageNode[] }

/** Builds the category tree from definitions + custom pages. */
export function buildTree(): PageNode[] {
  const byId = new Map<string, PageNode>();
  const roots: PageNode[] = [];
  const ensure = (path: string[]): PageNode => {
    const id = pathKey(path);
    let n = byId.get(id);
    if (n) return n;
    n = { id, path, title: path[path.length - 1] ?? '', children: [] };
    byId.set(id, n);
    if (path.length === 1) roots.push(n);
    else ensure(path.slice(0, -1)).children.push(n);
    return n;
  };
  const all = [...listPages().map((p) => p.path), ...listDefinitions().map((d) => d.category)];
  for (const p of all) if (p.length) ensure(p);
  const rank = (t: string): number => { const i = TOP_LEVEL_ORDER.indexOf(t); return i < 0 ? 99 : i; };
  roots.sort((a, b) => rank(a.title) - rank(b.title) || a.title.localeCompare(b.title));
  for (const n of byId.values()) n.children.sort((a, b) => a.title.localeCompare(b.title));
  return roots;
}

export function definitionsForPath(path: readonly string[]): SettingDefinition[] {
  const id = pathKey(path);
  return listDefinitions().filter((d) => pathKey(d.category) === id).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}
