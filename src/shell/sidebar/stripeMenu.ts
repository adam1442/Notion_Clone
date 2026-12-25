import { getKeybindingLabel } from '@/actions/keymap/keymap';
import { DEFAULT_SIZES, useLayout } from '@/state/layout.store';
import { PLACEMENTS, PRESET_IDS, PRESETS, placementOf, resolveEntry } from '@/state/sidebar';
import { menuHeader, menuSeparator, type MenuItem, type MenuOptions } from '@/ui/menuStore';
import { TOOL_WINDOW_CATEGORIES, toolWindows, type Anchor, type ToolWindowCategory, type ToolWindowDescriptor } from '@/shell/toolWindows';
import { applyPreset, hideAllExceptActive, hideFromSidebar, openSidebarSettings, resetToDefault, showAll, toggleShown } from './sidebarActions';
import { getShownNow, setShown } from './sidebarState';

export const STRIPE_MENU_OPTIONS: MenuOptions = { filter: { placeholder: 'Filter tool windows…', minItems: 12 } };

export function shortcutOf(d: ToolWindowDescriptor): string | undefined {
  return getKeybindingLabel(`toolWindow.toggle.${d.id}`) ?? (d.shortcutIndex !== undefined ? `Alt+${d.shortcutIndex}` : undefined);
}

const categoryOf = (d: ToolWindowDescriptor): ToolWindowCategory => (TOOL_WINDOW_CATEGORIES.includes(d.category) ? d.category : 'Other');

/** `[header, ...items]` per non-empty category, in the fixed category order. */
function byCategory(list: readonly ToolWindowDescriptor[], item: (d: ToolWindowDescriptor) => MenuItem, prefix: string): MenuItem[] {
  const out: MenuItem[] = [];
  for (const cat of TOOL_WINDOW_CATEGORIES) {
    const ds = list.filter((d) => categoryOf(d) === cat);
    if (!ds.length) continue;
    out.push(menuHeader(`${prefix}-h-${cat}`, cat), ...ds.map(item));
  }
  return out;
}

const SIZE_PRESETS: Record<Anchor, Array<[string, number]>> = {
  left: [['Small', 220], ['Medium', 300], ['Large', 420]],
  right: [['Small', 240], ['Medium', 320], ['Large', 440]],
  bottom: [['Small', 180], ['Medium', 280], ['Large', 400]],
};

function windowSection(d: ToolWindowDescriptor): MenuItem[] {
  const list = toolWindows.list();
  const entry = resolveEntry(d, list.findIndex((x) => x.id === d.id), useLayout.getState().stripeConfig);
  const st = useLayout.getState();
  const open = st.active[entry.anchor] === d.id || !!st.floatOpen[d.id];
  const temporary = !getShownNow().has(d.id);
  const sizeOf = st.sizes[entry.anchor];
  return [
    { id: 'f-open', label: open ? `Close ${d.title}` : `Open ${d.title}`, icon: d.icon, pinned: true, run: () => st.toggleToolWindow(d.id) },
    temporary
      ? { id: 'f-keep', label: 'Keep in Sidebar', icon: 'check', pinned: true, run: () => setShown(d.id, true) }
      : { id: 'f-hide', label: 'Hide from Sidebar', icon: 'minus', pinned: true, run: () => hideFromSidebar(d.id) },
    { id: 'f-up', label: 'Move Up', icon: 'arrow-up', pinned: true, disabled: temporary, run: () => st.stepToolWindow(d.id, -1, (id) => getShownNow().has(id)) },
    { id: 'f-down', label: 'Move Down', icon: 'arrow-down', pinned: true, disabled: temporary, run: () => st.stepToolWindow(d.id, 1, (id) => getShownNow().has(id)) },
    {
      id: 'f-move', label: 'Move to', pinned: true,
      submenu: PLACEMENTS.map((p): MenuItem => ({
        id: `mv-${p.id}`, label: p.label, checked: placementOf(entry) === p.id, run: () => st.placeToolWindow(d.id, { anchor: p.anchor, group: p.group }),
      })),
    },
    {
      id: 'f-mode', label: 'View Mode', pinned: true,
      submenu: [
        { id: 'vm-dock', label: 'Dock Pinned', checked: true },
        { id: 'vm-unpinned', label: 'Dock Unpinned', checked: false, disabled: true },
        { id: 'vm-undock', label: 'Undock', checked: false, disabled: true },
      ],
    },
    {
      id: 'f-resize', label: 'Resize', pinned: true,
      submenu: [
        ...SIZE_PRESETS[entry.anchor].map(([name, px]): MenuItem => ({ id: `rs-${name}`, label: `${name} (${px} px)`, checked: sizeOf === px, run: () => st.setSize(entry.anchor, px) })),
        menuSeparator('rs-sep'),
        { id: 'rs-reset', label: 'Reset Size', run: () => st.setSize(entry.anchor, DEFAULT_SIZES[entry.anchor]) },
      ],
    },
    { ...menuSeparator('f-sep'), pinned: true },
  ];
}

/** The stripe menu: [window section] + all tool windows as checkable items by category + sticky footer. Re-built after each toggle. */
export function buildStripeMenu(focusId?: string): MenuItem[] {
  const descs = toolWindows.list();
  const focus = focusId ? toolWindows.get(focusId) : undefined;
  const shown = getShownNow();
  const footer: MenuItem[] = [
    { id: 'ft-all', label: 'Show All', pinned: true, sticky: 'bottom', run: showAll },
    { id: 'ft-active', label: 'Hide All Except Active', pinned: true, sticky: 'bottom', run: hideAllExceptActive },
    { id: 'ft-reset', label: 'Reset to Default', pinned: true, sticky: 'bottom', run: resetToDefault },
    {
      id: 'ft-presets', label: 'Presets', pinned: true, sticky: 'bottom',
      submenu: PRESET_IDS.map((p): MenuItem => ({ id: `pr-${p}`, label: PRESETS[p].title, run: () => applyPreset(p) })),
    },
    { id: 'ft-settings', label: 'Sidebar Settings…', icon: 'settings', pinned: true, sticky: 'bottom', run: openSidebarSettings },
  ];
  return [
    ...(focus ? windowSection(focus) : []),
    ...byCategory(descs, (d): MenuItem => ({ id: `tw-${d.id}`, label: d.title, icon: d.icon, shortcut: shortcutOf(d), checked: shown.has(d.id), keepOpenOnClick: true, run: () => toggleShown(d.id) }), 'cb'),
    ...footer,
  ];
}

/** “⋯ All Tool Windows”: a plain open-menu (no checkboxes) — one click opens any window, shown in the sidebar or not. */
export function buildAllWindowsMenu(): MenuItem[] {
  return byCategory(toolWindows.list(), (d): MenuItem => ({ id: `open-${d.id}`, label: d.title, icon: d.icon, shortcut: shortcutOf(d), run: () => useLayout.getState().toggleToolWindow(d.id) }), 'all');
}

/** Windows that do not fit vertically (checkmark = open). */
export function buildOverflowMenu(ids: readonly string[]): MenuItem[] {
  const st = useLayout.getState();
  return ids.flatMap((id): MenuItem[] => {
    const d = toolWindows.get(id);
    if (!d) return [];
    const a = resolveEntry(d, toolWindows.list().indexOf(d), st.stripeConfig).anchor;
    return [{ id: `ov-${id}`, label: d.title, icon: d.icon, shortcut: shortcutOf(d), checked: st.active[a] === id || !!st.floatOpen[id], run: () => st.toggleToolWindow(id) }];
  });
}
