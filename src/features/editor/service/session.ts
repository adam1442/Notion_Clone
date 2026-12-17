import { registerFlush } from '@/state/persist';
import { platformReady } from '@/app/services';
import { debounce } from '@/core/async';
import { createLogger } from '@/core/log';
import { normalizeKey } from '@/platform/path';
import { cheapViewStates, type CheapViewState } from './documents';
import { allOpenPaths, groupsActions, leaves, useGroups, type GroupModel, type LayoutNode } from './groupsStore';

const log = createLogger('editor.session');
const KEY = 'editor.session';

interface SavedSession {
  v: 1;
  groups: Record<number, GroupModel>;
  layout: LayoutNode;
  focused: number;
  closed: string[];
  view: Record<string, CheapViewState>;
}

const restoredView = new Map<string, CheapViewState>();

/** One-shot cursor/scroll restore for tabs that come from the saved session. */
export function takeRestoredView(path: string): CheapViewState | undefined {
  const k = normalizeKey(path);
  const v = restoredView.get(k);
  restoredView.delete(k);
  return v;
}

export async function restoreSession(): Promise<void> {
  const platform = await platformReady;
  try {
    const saved = await platform.store.get<SavedSession>(KEY);
    if (!saved || saved.v !== 1 || !saved.layout || !saved.groups) return;
    const exists = new Map<string, boolean>();
    for (const g of Object.values(saved.groups)) for (const t of g.tabs) exists.set(t.path, !!(await platform.fs.stat(t.path)));
    const groups: Record<number, GroupModel> = {};
    for (const g of Object.values(saved.groups)) {
      const tabs = g.tabs.filter((t) => exists.get(t.path));
      groups[g.id] = { id: g.id, tabs, active: tabs.some((t) => t.path === g.active) ? g.active : tabs[0]?.path ?? null };
    }
    // Drop groups that lost all their tabs, unless that would leave none.
    const nonEmpty = Object.values(groups).filter((g) => g.tabs.length > 0);
    if (nonEmpty.length === 0) return;
    if (nonEmpty.length !== Object.keys(groups).length) return; // keep it simple: partial layouts are discarded
    const focused = groups[saved.focused] ? saved.focused : leaves(saved.layout)[0];
    for (const [p, v] of Object.entries(saved.view ?? {})) restoredView.set(normalizeKey(p), v);
    groupsActions.replaceAll(groups, saved.layout, focused, saved.closed ?? []);
  } catch (err) {
    log.warn('session restore failed', err);
  }
}

export function startSessionPersistence(): () => void {
  const save = debounce(() => {
    const s = useGroups.getState();
    void platformReady.then((p) =>
      p.store.set<SavedSession>(KEY, { v: 1, groups: s.groups, layout: s.layout, focused: s.focused, closed: s.closed, view: cheapViewStates(allOpenPaths()) }),
    );
  }, 600);
  registerFlush(() => save.flush());
  const off = useGroups.subscribe(() => save());
  const onHide = (): void => save.flush?.();
  window.addEventListener('pagehide', onHide);
  return () => {
    off();
    window.removeEventListener('pagehide', onHide);
  };
}
