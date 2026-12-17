import { getKeybindingLabel } from '@/actions/keymap/keymap';
import { notify } from '@/state/notifications.store';
import { markKeyboardInvocation, menuSeparator, showContextMenu, type MenuItem } from './contextMenu';
import { readClipboard, writeClipboard } from './clipboard';

/**
 * Global input plumbing for context menus (installed once by <ContextMenuHost/>):
 *  1. the context-menu key / Shift+F10 opens the menu of the focused element (by re-dispatching a `contextmenu` event);
 *  2. text inputs / textareas / contenteditables that have no menu of their own get Cut / Copy / Paste / Select All.
 * Monaco (own menu + own key handling) and xterm (terminal menu) are skipped.
 */

const TEXT_INPUT_TYPES = new Set(['text', 'search', 'url', 'tel', 'email', 'password']);
type TextField = HTMLInputElement | HTMLTextAreaElement;

function textField(t: Element): TextField | null {
  if (t instanceof HTMLTextAreaElement) return t;
  if (t instanceof HTMLInputElement && TEXT_INPUT_TYPES.has(t.type)) return t;
  return null;
}

const label = (id: string, dflt: string): string => getKeybindingLabel(id) ?? dflt;

function selectedText(field: TextField | null): string {
  if (field) {
    if (field instanceof HTMLInputElement && field.type === 'password') return '';
    return field.value.slice(field.selectionStart ?? 0, field.selectionEnd ?? 0);
  }
  return window.getSelection()?.toString() ?? '';
}

/** Exported for the #/dev/menus gallery. */
export function buildEditMenu(el: HTMLElement): MenuItem[] {
  const field = textField(el);
  const editable = field ? !field.readOnly && !field.disabled : el.isContentEditable;
  const sel = selectedText(field);
  const back = (): void => el.focus({ preventScroll: true });
  const paste = async (): Promise<void> => {
    back();
    const text = await readClipboard();
    if (text !== null) {
      back();
      if (!document.execCommand('insertText', false, text) && field) field.setRangeText(text, field.selectionStart ?? 0, field.selectionEnd ?? 0, 'end');
      return;
    }
    back();
    let ok = false;
    try {
      ok = document.execCommand('paste');
    } catch {
      ok = false;
    }
    if (!ok) notify({ kind: 'info', title: 'Clipboard access was blocked', message: 'Use Ctrl+V to paste here.', timeoutMs: 3500 });
  };
  return [
    {
      id: 'cut', label: 'Cu&t', icon: 'cut', shortcut: label('edit.cut', 'Ctrl+X'), disabled: !editable || !sel,
      run: () => {
        void writeClipboard(sel).then((ok) => {
          if (!ok) return;
          back();
          document.execCommand('delete');
        });
      },
    },
    { id: 'copy', label: '&Copy', icon: 'copy', shortcut: label('edit.copy', 'Ctrl+C'), disabled: !sel, run: () => void writeClipboard(sel) },
    { id: 'paste', label: '&Paste', icon: 'paste', shortcut: label('edit.paste', 'Ctrl+V'), disabled: !editable, run: () => void paste() },
    menuSeparator('sep'),
    {
      id: 'all', label: 'Select &All', shortcut: label('edit.selectAll', 'Ctrl+A'),
      run: () => {
        back();
        if (field) field.select();
        else document.execCommand('selectAll');
      },
    },
  ];
}

function onContextMenu(e: MouseEvent): void {
  if (e.defaultPrevented || !(e.target instanceof Element)) return;
  const t = e.target;
  if (t.closest('.monaco-editor, .xterm, .kk-native-menu')) return;
  const field = textField(t);
  const host = field ?? t.closest<HTMLElement>('[contenteditable=""], [contenteditable="true"]');
  if (!host) return;
  showContextMenu(e, buildEditMenu(host));
}

const isMenuKey = (e: KeyboardEvent): boolean => e.key === 'ContextMenu' || (e.shiftKey && !e.ctrlKey && !e.altKey && e.key === 'F10');

function onKeyDown(e: KeyboardEvent): void {
  if (e.defaultPrevented || !isMenuKey(e)) return;
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || active === document.body) return;
  if (active.closest('.monaco-editor, [data-menu-root]')) return; // Monaco has its own handling; open menus handle keys themselves
  const descendant = active.getAttribute('aria-activedescendant');
  const target = (descendant ? document.getElementById(descendant) : null) ?? active;
  const r = target.getBoundingClientRect();
  const ev = new MouseEvent('contextmenu', {
    bubbles: true,
    cancelable: true,
    button: 2,
    clientX: Math.round(r.left + Math.min(24, r.width / 2)),
    clientY: Math.round(r.top + Math.min(r.height / 2, 18)),
  });
  markKeyboardInvocation(true);
  const notHandled = target.dispatchEvent(ev);
  markKeyboardInvocation(false);
  if (!notHandled) e.preventDefault(); // some handler opened a menu: suppress the native one
  else if (!(active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement)) e.preventDefault();
}

export function installMenuInput(): () => void {
  window.addEventListener('contextmenu', onContextMenu);
  window.addEventListener('keydown', onKeyDown);
  return () => {
    window.removeEventListener('contextmenu', onContextMenu);
    window.removeEventListener('keydown', onKeyDown);
  };
}
