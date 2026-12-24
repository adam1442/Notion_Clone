import { listActions } from '@/actions/registry';
import { buildMainMenuItems } from '@/actions/menuModel';
import { toolWindows } from '@/shell/toolWindows';
import { useStatusBarRegistry } from '@/shell/statusBarWidgets';
import { listDefinitions, listPages } from '@/features/settings/registry';
import { listDocBarIds } from '@/features/editor/ui/docBars';
import { editorMenuContributorCount } from '@/features/editor/monaco/editorMenu';
import { listExplorerMenuContributorIds } from '@/features/explorer/menus';
import { codeLensRegistry } from '@/features/codelens/registry';
import { ALL_ORDER } from '@/features/search/controller';
import { docEvents } from '@/features/editor/service/documents';
import { saveEvents } from '@/features/editor/service/saveService';
import { externalEvents } from '@/features/editor/service/externalChanges';
import type { MenuItem } from '@/ui/menuStore';

/**
 * Deterministic, data-only picture of every extension registry the feature modules write into.
 * Functions and React components are dropped (JSON.stringify), so two runs only differ when a registration
 * (id, title, keys, menu placement, settings, …) differs. Used by the golden test (`registries.golden.test.ts`).
 *
 * Lists whose *order* is observable keep their order (tool windows: stripe order; menus: rendered order; search
 * providers); the rest is sorted by id so unrelated activation-order changes do not produce noise.
 */
type Json = unknown;

const plain = (value: unknown): Json => JSON.parse(JSON.stringify(value ?? null)) as Json;

/** Defaults computed from the machine (CPU count …) would make the golden file differ between sandbox and CI. */
const MACHINE_DEPENDENT_DEFAULTS = new Set(['build.maxCpuCount']);
const settingRow = (d: { key: string; default?: unknown }): Json => plain(MACHINE_DEPENDENT_DEFAULTS.has(d.key) ? { ...d, default: '<machine-dependent>' } : d);
const byId = <T extends { id: string }>(list: readonly T[]): T[] => [...list].sort((a, b) => a.id.localeCompare(b.id));

function menuShape(items: readonly MenuItem[]): Json[] {
  return items.map((item) => {
    const entry: Record<string, Json> = { id: item.id, label: item.label };
    const children = item.submenu;
    if (children) entry.submenu = menuShape(children);
    return entry;
  });
}

export interface RegistrySnapshot {
  actions: Json[];
  menu: Json[];
  toolWindows: Json[];
  statusBarWidgets: Json[];
  settings: Json[];
  settingsPages: Json[];
  docBars: string[];
  explorerMenuContributors: string[];
  editorMenuContributorCount: number;
  codeLensContributors: string[];
  searchProviders: string[];
  listenerCounts: Record<string, number>;
}

export function collectRegistrySnapshot(): RegistrySnapshot {
  return {
    actions: byId(listActions()).map((a) => plain(a)),
    menu: menuShape(buildMainMenuItems()),
    toolWindows: toolWindows.list().map((d) => plain(d)),
    statusBarWidgets: useStatusBarRegistry.getState().items.map((w) => plain(w)),
    settings: [...listDefinitions()].sort((a, b) => a.key.localeCompare(b.key)).map(settingRow),
    settingsPages: [...listPages()].sort((a, b) => a.path.join('/').localeCompare(b.path.join('/'))).map((p) => plain(p)),
    docBars: [...listDocBarIds()].sort(),
    explorerMenuContributors: [...listExplorerMenuContributorIds()].sort(),
    editorMenuContributorCount: editorMenuContributorCount(),
    codeLensContributors: codeLensRegistry.list().map((c) => c.id).sort(),
    searchProviders: [...ALL_ORDER],
    listenerCounts: {
      'doc.opened': docEvents.opened.size,
      'doc.disposed': docEvents.disposed.size,
      'doc.contentChanged': docEvents.contentChanged.size,
      'doc.dirtyChanged': docEvents.dirtyChanged.size,
      'save.afterSave': saveEvents.afterSave.size,
      'external.changes': externalEvents.size,
    },
  };
}
