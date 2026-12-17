import { confirmDialog } from '@/features/project/dialogs';
import { EditorService } from '@/features/editor/service/EditorService';
import { applyWorkspaceEdit } from '@/features/lsp/applyWorkspaceEdit';
import { basename } from '@/platform/path';
import { notify } from '@/state/notifications.store';
import type { WpfProject } from '../../project/core/project';
import { toWorkspaceEdit } from '../../project/runtime/edits';
import { getRuntime } from '../../project/runtime/service';
import { showPick } from '../ui/PickDialog';
import type { ResNode, Usage } from './model';
import { writeClipboard } from '@/ui/clipboard';

const lineCol = (text: string, offset: number): { line: number; column: number } => {
  let line = 1;
  let last = -1;
  for (let i = text.indexOf('\n'); i >= 0 && i < offset; i = text.indexOf('\n', i + 1)) {
    line++;
    last = i;
  }
  return { line, column: offset - last };
};

export async function openAt(p: WpfProject, file: string, offset: number): Promise<void> {
  const text = p.xamlText(file) ?? '';
  await EditorService.openFile(file, lineCol(text, offset));
}

export const openDefinition = (p: WpfProject, n: ResNode): Promise<void> => (n.entry ? openAt(p, n.entry.file, n.entry.keyStart) : Promise.resolve());

export async function findUsages(p: WpfProject, n: ResNode, usage: Usage): Promise<void> {
  const key = n.entry?.key;
  if (!key) return;
  const sites = usage.sites.get(key) ?? [];
  if (!sites.length) {
    notify({ kind: 'info', title: 'Find Usages', message: `No StaticResource/DynamicResource references to “${key}” (it may be used implicitly or from code).`, timeoutMs: 5000 });
    return;
  }
  const items = sites.map((s) => {
    const text = p.xamlText(s.file) ?? '';
    const lc = lineCol(text, s.offset);
    const lineText = text.slice(text.lastIndexOf('\n', s.offset - 1) + 1, text.indexOf('\n', s.offset) < 0 ? undefined : text.indexOf('\n', s.offset)).trim();
    return { label: `${basename(s.file)}:${lc.line}`, detail: lineText.slice(0, 140), value: s };
  });
  const hit = await showPick(`Usages of ${key} (${sites.length})`, items);
  if (hit) await openAt(p, hit.file, hit.offset);
}

/** Rename goes through X2's rename provider (F2 at the definition: XAML refs + C# string literals, with preview). */
export async function renameResource(p: WpfProject, n: ResNode): Promise<void> {
  if (!n.entry) return;
  await openDefinition(p, n);
  setTimeout(() => void EditorService.activeEditor?.getAction('editor.action.rename')?.run(), 250);
}

export const copyReference = async (n: ResNode): Promise<void> => {
  if (!n.entry || n.entry.implicit) return;
  await writeClipboard(`{StaticResource ${n.entry.key}}`);
  notify({ kind: 'info', title: 'Copied', message: `{StaticResource ${n.entry.key}}`, timeoutMs: 2000 });
};

export async function deleteResource(p: WpfProject, n: ResNode, usage: Usage): Promise<boolean> {
  const e = n.entry;
  const rt = getRuntime();
  if (!e || !rt) return false;
  const uses = e.implicit ? 0 : usage.counts.get(e.key) ?? 0;
  const ok = await confirmDialog({
    title: 'Delete Resource',
    message: uses ? `“${e.key}” is referenced ${uses} time${uses > 1 ? 's' : ''}. Deleting it leaves those references unresolved. Delete anyway?` : `Delete “${e.key}” from ${basename(e.file)}?`,
    confirmLabel: 'Delete',
  });
  if (!ok) return false;
  const text = p.xamlText(e.file) ?? '';
  let a = e.elStart;
  let b = e.elEnd;
  const ls = text.lastIndexOf('\n', a - 1) + 1;
  const m = /^[ \t]*\r?\n/.exec(text.slice(b));
  if (/^[ \t]*$/.test(text.slice(ls, a)) && m) {
    a = ls;
    b += m[0].length;
  }
  const edit = await toWorkspaceEdit(rt, [{ path: e.file, start: a, end: b, text: '' }]);
  if (!edit) return false;
  await applyWorkspaceEdit(edit, { label: `Delete resource ${e.key}`, verb: 'Delete Resource', toast: true });
  return true;
}
