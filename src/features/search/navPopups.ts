import { executeAction } from '@/actions/registry';
import { getKeybindingLabel } from '@/actions/keymap/keymap';
import { EditorService } from '@/features/editor/service/EditorService';
import { LspService, type LspSymbol, type Span } from '@/features/lsp/service';
import { toolWindows } from '@/shell/toolWindows';
import { useLayout } from '@/state/layout.store';
import { basename } from '@/platform/path';
import { notify } from '@/state/notifications.store';
import { GENERATORS, runGenerator } from './generate';
import { nav, useNav } from './navHistory';
import { openPopup, type ListPopupItem } from './popupStore';
import { openPath } from './providers/filesProvider';

function fileItems(paths: string[]): ListPopupItem[] {
  const seen = new Set<string>();
  const out: ListPopupItem[] = [];
  for (const p of paths) {
    if (seen.has(p)) continue;
    seen.add(p);
    out.push({ id: p, label: basename(p), detail: EditorService.relativePath(p), fileName: p, run: () => openPath(p) });
  }
  return out;
}

export function showRecentFiles(): void {
  const viewed = (): ListPopupItem[] => [
    ...fileItems([...EditorService.getMruList(), ...useNav.getState().recentFiles]),
    ...toolWindows.list().map((d): ListPopupItem => ({ id: `tw:${d.id}`, label: d.title, detail: 'Tool window', icon: d.icon, shortcut: getKeybindingLabel(`toolWindow.toggle.${d.id}`) ?? (d.shortcutIndex ? `Alt+${d.shortcutIndex}` : undefined), run: () => useLayout.getState().showToolWindow(d.id) })),
  ];
  openPopup({ kind: 'list', spec: { title: 'Recent Files', hint: 'Type to filter recent files', empty: 'No recent files', items: viewed(), toggle: { label: 'Recently edited files', value: false, reload: (v) => (v ? fileItems(useNav.getState().recentEdited) : viewed()) } } });
}

export function showRecentLocations(): void {
  const s = useNav.getState();
  const items: ListPopupItem[] = [...s.locations, ...s.edits].sort((a, b) => b.ts - a.ts).slice(0, 100).map((l, i) => ({
    id: `${l.path}:${l.line}:${i}`, label: l.text || `Line ${l.line}`, detail: `${basename(l.path)}:${l.line}`, fileName: l.path, run: () => void nav.go(l),
  }));
  openPopup({ kind: 'list', spec: { title: 'Recent Locations', empty: 'No recent locations yet', items } });
}

function flattenSymbols(list: LspSymbol[], depth: number, path: string, out: ListPopupItem[]): void {
  for (const s of list) {
    out.push({ id: `${s.name}:${s.nameLine}`, label: s.name, detail: s.detail, symbol: s.spriteKind, indent: depth, run: () => void EditorService.openFile(path, { line: s.nameLine, column: s.nameColumn }) });
    flattenSymbols(s.children, depth + 1, path, out);
  }
}

export function showFileStructure(): void {
  const path = EditorService.activePath;
  if (!path) return void notify({ kind: 'info', title: 'File Structure', message: 'Open a file first.', timeoutMs: 2500 });
  openPopup({ kind: 'list', spec: { title: `File Structure — ${basename(path)}`, hint: 'Type to filter members', empty: 'No structure available', items: async () => { const out: ListPopupItem[] = []; flattenSymbols(await LspService.documentSymbols(path), 0, path, out); return out; } } });
}

function caretSpan(): { path: string; span: Span } | null {
  const ed = EditorService.activeEditor;
  const path = EditorService.activePath;
  const sel = ed?.getSelection();
  if (!ed || !path || !sel) return null;
  return { path, span: { startLine: sel.startLineNumber, startColumn: sel.startColumn, endLine: sel.endLineNumber, endColumn: sel.endColumn } };
}

async function actionItems(only: string[]): Promise<ListPopupItem[]> {
  const c = caretSpan();
  if (!c) return [];
  const acts = await LspService.codeActionsAt(c.path, c.span, only);
  return acts.map((a, i) => ({ id: `${i}:${a.title}`, label: a.title, detail: a.kind, icon: 'build', disabled: !!a.disabledReason, run: () => void a.run().then(() => EditorService.activeEditor?.focus()) }));
}

export function showRefactorThis(): void {
  openPopup({ kind: 'list', spec: { title: 'Refactor This', hint: 'Type to filter refactorings', empty: 'No refactorings available at the caret', items: async () => [
    { id: 'rename', label: 'Rename…', icon: 'pencil', shortcut: getKeybindingLabel('code.rename'), run: () => void executeAction('code.rename') },
    ...(await import('@/features/xaml/x3/monaco/refactorThis').then((m) => m.xamlRefactorItems()).catch(() => [])),
    ...(await import('@/features/mvvm/apply').then((m) => m.mvvmRefactorItems()).catch(() => [])),
    ...(await actionItems(['refactor'])),
  ] } });
}

export function showGenerate(): void {
  openPopup({ kind: 'list', spec: { title: 'Generate', hint: 'Type to filter', empty: 'Nothing to generate here', items: async () => [
    ...(await actionItems(['source', 'refactor.generate'])),
    ...GENERATORS.map((g): ListPopupItem => ({ id: `gen:${g.id}`, label: g.title, detail: 'built-in', icon: 'plus', run: () => void runGenerator(g) })),
  ] } });
}

/** Runs the first LSP refactoring whose title matches (Refactor menu entries). */
export async function runRefactorMatching(re: RegExp, label: string): Promise<void> {
  const items = await actionItems(['refactor']);
  const hit = items.find((i) => re.test(i.label) && !i.disabled);
  if (hit) hit.run();
  else notify({ kind: 'info', title: label, message: 'Not available at the caret (the language server offers no such refactoring here).', timeoutMs: 3500 });
}
