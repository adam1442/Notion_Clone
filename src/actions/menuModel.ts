import { toDisposable } from '@/core/disposable';
import { track } from '@/core/registrationScope';
import type { Disposable } from '@/platform/types';
import { menuSeparator, type MenuItem } from '@/ui/menuStore';
import { executeAction, getAction, isActionChecked, listActions } from './registry';
import { contextKeys } from './contextKeys';
import { getKeybindingLabel } from './keymap/keymap';

/**
 * Main-menu model. Items come from `ActionDescriptor.menu` and from `contributeMenu` (used for actions owned by other agents),
 * plus dynamic submenus. Items whose action is not registered are silently omitted.
 */
export interface MenuContribution {
  path: string[];
  order: number;
  group?: string;
  actionId?: string;
  /** Dynamic submenu / items (Open Recent, Tool Windows…). With `label` it becomes a submenu, otherwise items are inlined. */
  build?: () => MenuItem[];
  label?: string;
}

export const TOP_LEVEL = ['File', 'Edit', 'View', 'Navigate', 'Code', 'Refactor', 'Build', 'Run', 'Tools', 'Git', 'Window', 'Help'] as const;
const contributions: MenuContribution[] = [];
const folderOrder = new Map<string, number>();

export function contributeMenu(c: MenuContribution | MenuContribution[]): Disposable {
  const list = Array.isArray(c) ? c : [c];
  contributions.push(...list);
  return track(
    toDisposable(() => {
      for (const item of list) {
        const i = contributions.indexOf(item);
        if (i >= 0) contributions.splice(i, 1);
      }
    }),
  );
}
export function setFolderOrder(path: string[], order: number): void {
  folderOrder.set(path.join('/'), order);
}

interface Node { name: string; path: string[]; children: Map<string, Node>; items: MenuContribution[] }

/** `editorFocus` is false while a menu is open, so editor actions are enabled in menus when any editor exists. */
function menuWhen(when: string | undefined): boolean {
  return contextKeys.evaluate(when?.replace(/\beditorFocus\b/g, 'hasEditor'));
}

export function actionMenuItem(id: string, labelOverride?: string): MenuItem | null {
  const a = getAction(id);
  if (!a) return null;
  let enabled = menuWhen(a.when);
  try {
    if (enabled && a.enabled) enabled = a.enabled({ source: 'menu' });
  } catch {
    enabled = false;
  }
  return {
    id: a.id,
    label: labelOverride ?? a.title,
    icon: a.icon,
    shortcut: getKeybindingLabel(a.id),
    disabled: !enabled,
    checked: a.checked ? isActionChecked(a, { source: 'menu' }) : undefined,
    run: () => void executeAction(a.id, undefined, 'menu'),
  };
}

function nodeOrder(n: Node): number {
  const explicit = folderOrder.get(n.path.join('/'));
  if (explicit !== undefined) return explicit;
  let m = Infinity;
  for (const i of n.items) m = Math.min(m, i.order);
  for (const c of n.children.values()) m = Math.min(m, nodeOrder(c));
  return m;
}

function build(n: Node): MenuItem[] {
  type Entry = { order: number; group: string; items: MenuItem[] };
  const entries: Entry[] = [];
  for (const c of n.items) {
    const items = c.actionId ? [actionMenuItem(c.actionId)] : c.build ? c.build() : [];
    const real = items.filter((i): i is MenuItem => !!i);
    if (real.length === 0) continue;
    if (c.label && c.build) entries.push({ order: c.order, group: c.group ?? '', items: [{ id: `dyn:${n.path.join('/')}/${c.label}`, label: c.label, submenu: real }] });
    else entries.push({ order: c.order, group: c.group ?? '', items: real });
  }
  for (const child of n.children.values()) {
    const sub = build(child);
    if (sub.length === 0) continue;
    entries.push({ order: nodeOrder(child), group: '', items: [{ id: `menu:${child.path.join('/')}`, label: child.name, submenu: sub }] });
  }
  entries.sort((a, b) => a.order - b.order);
  const out: MenuItem[] = [];
  let prevGroup: string | null = null;
  let sepN = 0;
  for (const e of entries) {
    if (prevGroup !== null && e.group !== prevGroup) out.push(menuSeparator(`sep-${n.path.join('/')}-${sepN++}`));
    out.push(...e.items);
    prevGroup = e.group;
  }
  return out;
}

export function buildMainMenuItems(): MenuItem[] {
  const root: Node = { name: '', path: [], children: new Map(), items: [] };
  const all: MenuContribution[] = [...contributions];
  for (const a of listActions()) if (a.menu) all.push({ ...a.menu, actionId: a.id });
  for (const c of all) {
    let n = root;
    c.path.forEach((seg, i) => {
      let next = n.children.get(seg);
      if (!next) {
        next = { name: seg, path: c.path.slice(0, i + 1), children: new Map(), items: [] };
        n.children.set(seg, next);
      }
      n = next;
    });
    n.items.push(c);
  }
  const tops = [...root.children.values()].sort((a, b) => {
    const ia = (TOP_LEVEL as readonly string[]).indexOf(a.name);
    const ib = (TOP_LEVEL as readonly string[]).indexOf(b.name);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
  return tops.flatMap((t) => {
    const sub = build(t);
    return sub.length ? [{ id: `menu:${t.name}`, label: t.name, submenu: sub } satisfies MenuItem] : [];
  });
}
