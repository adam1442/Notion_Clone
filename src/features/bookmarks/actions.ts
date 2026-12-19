import { registerAction } from '@/actions/registry';
import { EditorService } from '@/features/editor/service/EditorService';
import { getSetting } from '@/features/settings/api';
import { confirmDialog } from '@/features/project/dialogs';
import { openPopup, type ListPopupItem } from '@/features/search/popupStore';
import { basename } from '@/platform/path';
import { notify } from '@/state/notifications.store';
import { useLayout } from '@/state/layout.store';
import { MAX_BOOKMARKS, samePath, useBookmarks, type Bookmark } from './store';

export function openBookmark(b: Bookmark): void {
  void EditorService.openFile(b.path, b.line > 0 ? { line: b.line } : {});
}

export async function clearAllBookmarks(ask: boolean): Promise<void> {
  const n = useBookmarks.getState().items.length;
  if (!n) return;
  if (ask && !(await confirmDialog({ title: 'Delete All Bookmarks', message: `Delete all ${n} bookmarks of this workspace?`, confirmLabel: 'Delete All' }))) return;
  useBookmarks.getState().clear();
}

interface Caret { path: string; line: number; preview: string }
function caret(): Caret | null {
  const ed = EditorService.activeEditor;
  const path = EditorService.activePath;
  const pos = ed?.getPosition();
  const model = ed?.getModel();
  if (!ed || !path || !pos || !model) return null;
  return { path, line: pos.lineNumber, preview: model.getLineContent(pos.lineNumber).trim().slice(0, 160) };
}
const full = (): void => { notify({ kind: 'warning', title: 'Bookmark limit reached', message: `At most ${MAX_BOOKMARKS} bookmarks per workspace.`, timeoutMs: 3000 }); };

/** Document order: by file name, then line. */
function ordered(): Bookmark[] {
  return [...useBookmarks.getState().items].sort((a, b) => a.path.toLowerCase().localeCompare(b.path.toLowerCase()) || a.line - b.line);
}

function step(dir: 1 | -1): void {
  const list = ordered();
  if (!list.length) { notify({ kind: 'info', title: 'No bookmarks', timeoutMs: 1500 }); return; }
  const c = caret();
  const cmp = (b: Bookmark): number => (c ? b.path.toLowerCase().localeCompare(c.path.toLowerCase()) || b.line - c.line : 0);
  const target = dir === 1 ? list.find((b) => cmp(b) > 0) : [...list].reverse().find((b) => cmp(b) < 0);
  const wrap = getSetting<boolean>('bookmarks.wrapAround') !== false;
  const hit = target ?? (wrap ? (dir === 1 ? list[0] : list[list.length - 1]) : undefined);
  if (hit) openBookmark(hit); else notify({ kind: 'info', title: dir === 1 ? 'No next bookmark' : 'No previous bookmark', timeoutMs: 1500 });
}

function showPopup(): void {
  openPopup({ kind: 'list', spec: {
    title: 'Bookmarks', hint: 'Type to filter bookmarks', empty: 'No bookmarks yet',
    items: async (): Promise<ListPopupItem[]> => ordered().map((b) => ({
      id: b.id, label: `${b.number !== undefined ? `[${b.number}] ` : ''}${b.description || b.preview || basename(b.path)}`,
      detail: b.line > 0 ? `${basename(b.path)}:${b.line}` : basename(b.path), icon: 'star', run: () => openBookmark(b),
    })),
  } });
}

const MENU = ['Navigate', 'Bookmarks'];
type Keys = { rider?: string[]; vs?: string[]; vscode?: string[] };
function reg(id: string, title: string, order: number, run: () => void, keys?: Keys, when?: string, inMenu = true): void {
  registerAction({ id, title, category: 'Navigate', keys, when, aliases: ['bookmark', 'mark'], menu: inMenu ? { path: MENU, order, group: 'bm' } : undefined, run });
}

export function registerBookmarkActions(): void {
  reg('bookmarks.toggle', 'Toggle Bookmark', 10, () => {
    const c = caret(); if (!c) return;
    const r = useBookmarks.getState().toggle(c.path, c.line, c.preview);
    if (r === 'full') full();
  }, { rider: ['F11'], vs: ['Ctrl+K Ctrl+K'], vscode: ['Ctrl+K Ctrl+Alt+K'] }, 'editorFocus');
  reg('bookmarks.toggleFile', 'Toggle Bookmark on Current File', 11, () => {
    const p = EditorService.activePath; if (!p) return;
    if (useBookmarks.getState().toggle(p, 0, '') === 'full') full();
  });
  reg('bookmarks.editDescription', 'Edit Bookmark Description…', 12, () => {
    const c = caret(); if (!c) return;
    let b = useBookmarks.getState().items.find((x) => x.line === c.line && samePath(x.path, c.path));
    if (!b) { useBookmarks.getState().toggle(c.path, c.line, c.preview); b = useBookmarks.getState().items.find((x) => x.line === c.line && samePath(x.path, c.path)); }
    if (!b) return;
    useLayout.getState().showToolWindow('bookmarks');
    useBookmarks.getState().setEditing(b.id);
  }, undefined, 'editorFocus');
  reg('bookmarks.show', 'Show Bookmarks', 20, showPopup, { rider: ['Shift+F11'], vs: ['Ctrl+K Ctrl+W'], vscode: ['Ctrl+K Ctrl+L'] });
  reg('bookmarks.next', 'Next Bookmark', 30, () => step(1), { rider: ['Ctrl+Shift+F2'], vs: ['Ctrl+K Ctrl+N'], vscode: ['Ctrl+K Ctrl+Alt+N'] });
  reg('bookmarks.previous', 'Previous Bookmark', 31, () => step(-1), { rider: ['Ctrl+Alt+Shift+F2'], vs: ['Ctrl+K Ctrl+P'], vscode: ['Ctrl+K Ctrl+Alt+P'] });
  reg('bookmarks.deleteAll', 'Delete All Bookmarks…', 40, () => void clearAllBookmarks(getSetting<boolean>('bookmarks.confirmDeleteAll') !== false));
  reg('bookmarks.openWindow', 'Bookmarks Tool Window', 41, () => useLayout.getState().showToolWindow('bookmarks'));
  for (let n = 0; n <= 9; n++) {
    reg(`bookmarks.setNumber${n}`, `Set Bookmark ${n}`, 50 + n, () => {
      const c = caret(); if (!c) return;
      if (useBookmarks.getState().setNumber(c.path, c.line, n, c.preview) === 'full') full();
    }, { rider: [`Ctrl+F11 ${n}`] }, 'editorFocus', n === 0);
    reg(`bookmarks.goto${n}`, `Go to Bookmark ${n}`, 70 + n, () => {
      const b = useBookmarks.getState().items.find((x) => x.number === n);
      if (b) openBookmark(b); else notify({ kind: 'info', title: `Bookmark ${n} is not set`, timeoutMs: 1500 });
    }, { rider: [`Ctrl+${n}`] }, undefined, n === 0);
  }
}
