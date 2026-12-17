import { useCallback, type MouseEvent as ReactMouseEvent } from 'react';
import { create } from 'zustand';
import type { UiIconName } from './icons/UiIcon';

export interface MenuItem {
  id: string;
  /** Empty for separators. */
  label: string;
  icon?: UiIconName;
  /** FileIcon sprite id (file/project/code symbols) — alternative to `icon`. */
  symbol?: string;
  shortcut?: string;
  disabled?: boolean;
  checked?: boolean;
  danger?: boolean;
  submenu?: MenuItem[];
  separator?: true;
  run?: () => void;
}

export const menuSeparator = (id: string): MenuItem => ({ id, label: '', separator: true });

export interface OpenMenu {
  key: number;
  items: MenuItem[];
  x: number;
  y: number;
  /** Esc/close returns focus here (the element that had focus when the menu opened, or the opening button). */
  returnFocus?: HTMLElement | null;
  /** Opened with the context-menu key / Shift+F10: mnemonics are underlined and the first item is highlighted. */
  byKeyboard?: boolean;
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
  const a = document.activeElement;
  return a instanceof HTMLElement && a !== document.body ? a : null;
};

/** Imperative API: open a context menu at the pointer. */
export function showContextMenu(event: PointerLike, items: MenuItem[]): void {
  event.preventDefault?.();
  event.stopPropagation?.();
  if (items.length === 0) return;
  counter += 1;
  useMenuStore.setState({ open: { key: counter, items, x: event.clientX, y: event.clientY, returnFocus: focusedElement(), byKeyboard: keyboardInvocation || undefined } });
  keyboardInvocation = false;
}

/** Opens a dropdown menu below an element (toolbar widgets, ⋮ buttons). */
export function showMenuBelow(el: Element, items: MenuItem[]): void {
  const r = el.getBoundingClientRect();
  counter += 1;
  useMenuStore.setState({
    open: { key: counter, items, x: r.left, y: r.bottom + 2, returnFocus: el instanceof HTMLElement ? el : null },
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
