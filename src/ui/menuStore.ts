import { isElement, overlayDoc } from './overlayDoc';
import { useCallback, type MouseEvent as ReactMouseEvent } from 'react';
import { create } from 'zustand';
import type { UiIconName } from './icons/UiIcon';
import { cleanMenu } from './menuClean';
import { getMenuPrefs } from './menuPrefs';

export interface MenuItem {
  id: string;
  /** Empty for separators. Title Case; `&` marks the mnemonic; “…” only when a dialog/input follows. */
  label: string;
  icon?: UiIconName;
  /** FileIcon sprite id (file/project/code symbols) — alternative to `icon`. */
  symbol?: string;
  shortcut?: string;
  disabled?: boolean;
  /** Checkbox state (or the selected radio when `radio` is set). */
  checked?: boolean;
  /** With `checked`: radio item (dot instead of check mark, role=menuitemradio). */
  radio?: boolean;
  danger?: boolean;
  /** Rarely useful when unavailable: vanishes instead of being dimmed (always, regardless of `ui.menus.showDisabled`). */
  hideWhenDisabled?: boolean;
  submenu?: MenuItem[];
  separator?: true;
  /** Small non-interactive section title (skipped by keyboard navigation). */
  header?: true;
  /** Checkable items that should stay open after a click (the menu re-reads `build()` afterwards, see `MenuOptions`). */
  keepOpenOnClick?: boolean;
  /** Always visible while the filter field is used (top sections, footer actions). */
  pinned?: boolean;
  /** Rendered outside the scrolling list, under it (footer actions stay reachable in a tall menu). Must be the LAST items. */
  sticky?: 'bottom';
  run?: () => void;
}

export const menuSeparator = (id: string): MenuItem => ({ id, label: '', separator: true });
export const menuHeader = (id: string, label: string): MenuItem => ({ id, label, header: true });

/** Items, or a builder that is called again after each `keepOpenOnClick` item so checkmarks stay current. */
export type MenuItems = MenuItem[] | (() => MenuItem[]);

export interface MenuOptions {
  /**
   * Filter-as-you-type field at the top. Shown automatically once a menu has more than 12 selectable top-level items;
   * `{ minItems }` changes the threshold, `false` disables it.
   */
  filter?: false | { placeholder?: string; minItems?: number };
  /** Minimum panel width in px (dropdowns pass the width of their button). */
  minWidth?: number;
  /** Labels are data (file names, branches, option values): skip the Title Case lint. */
  dynamic?: boolean;
}

export interface OpenMenu {
  key: number;
  items: MenuItem[];
  x: number;
  y: number;
  /** `performance.now()` when the open was requested (menu-open timing). */
  t0: number;
  /** Esc/close returns focus here (the element that had focus when the menu opened, or the opening button). */
  returnFocus?: HTMLElement | null;
  /** Opened with the context-menu key / Shift+F10: mnemonics are underlined and the first item is highlighted. */
  byKeyboard?: boolean;
  build?: () => MenuItem[];
  options?: MenuOptions;
}

interface MenuStore {
  open: OpenMenu | null;
}

export const useMenuStore = create<MenuStore>(() => ({ open: null }));
let counter = 0;

export interface PointerLike {
  clientX: number;
  clientY: number;
  preventDefault?: () => void;
  stopPropagation?: () => void;
}

let keyboardInvocation = false;
/** Called by the global context-menu-key handler right before it dispatches a synthetic `contextmenu` event. */
export function markKeyboardInvocation(on: boolean): void {
  keyboardInvocation = on;
}

const focusedElement = (): HTMLElement | null => {
  const a = overlayDoc().activeElement;
  return isElement(a) && a !== a.ownerDocument.body ? a : null;
};

function prepare(items: MenuItem[], options?: MenuOptions): MenuItem[] {
  const clean = cleanMenu(items, getMenuPrefs());
  if (import.meta.env.DEV && !options?.dynamic) void import('./menuLint').then((m) => m.lintMenuDev(items));
  return clean;
}

/** Imperative API: open a context menu at the pointer. */
export function showContextMenu(event: PointerLike, source: MenuItems, options?: MenuOptions): void {
  event.preventDefault?.();
  event.stopPropagation?.();
  const t0 = performance.now();
  const build = typeof source === 'function' ? source : undefined;
  const items = prepare(typeof source === 'function' ? source() : source, options);
  if (items.length === 0) return;
  counter += 1;
  useMenuStore.setState({ open: { key: counter, items, build, options, t0, x: event.clientX, y: event.clientY, returnFocus: focusedElement(), byKeyboard: keyboardInvocation || undefined } });
  keyboardInvocation = false;
}

/** Re-evaluates the builder of the open menu in place (same panel, scroll position and filter text are kept). */
export function refreshMenu(): void {
  const o = useMenuStore.getState().open;
  if (o?.build) useMenuStore.setState({ open: { ...o, items: prepare(o.build(), o.options) } });
}

/** Opens a dropdown menu below an element (toolbar widgets, ⋮ buttons, Select). */
export function showMenuBelow(el: Element, source: MenuItems, options?: MenuOptions): void {
  const t0 = performance.now();
  const r = el.getBoundingClientRect();
  const build = typeof source === 'function' ? source : undefined;
  const items = prepare(typeof source === 'function' ? source() : source, options);
  if (items.length === 0) return;
  counter += 1;
  useMenuStore.setState({
    open: { key: counter, items, build, options, t0, x: r.left, y: r.bottom + 2, returnFocus: isElement(el) ? el : null },
  });
}

export function closeContextMenu(): void {
  const open = useMenuStore.getState().open;
  if (!open) return;
  useMenuStore.setState({ open: null });
  open.returnFocus?.focus();
}

export function useContextMenu(items: MenuItem[] | ((e: ReactMouseEvent) => MenuItem[])) {
  return useCallback(
    (e: ReactMouseEvent) => showContextMenu(e, typeof items === 'function' ? items(e) : items),
    [items],
  );
}
