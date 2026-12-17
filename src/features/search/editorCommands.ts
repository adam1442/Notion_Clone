import { registerAction } from '@/actions/registry';
import { notify } from '@/state/notifications.store';
import { EditorService } from '@/features/editor/service/EditorService';
import type { UiIconName } from '@/ui/icons/UiIcon';
import { nav } from './navHistory';

/** Runs a Monaco command on the focused editor (menus/palette steal focus, so focus it first). */
export function runEditorCommand(id: string, payload: unknown = null): void {
  const ed = EditorService.activeEditor;
  if (!ed) return void notify({ kind: 'info', title: 'No editor', message: 'Open a file first.', timeoutMs: 2000 });
  ed.focus();
  ed.trigger('kk.action', id, payload);
}

interface Cmd { id: string; title: string; category: string; command: string; icon?: UiIconName; jump?: boolean; aliases?: string[] }
const COMMANDS: Cmd[] = [
  { id: 'nav.gotoDeclaration', title: 'Go to Declaration or Usages', category: 'Navigate', command: 'editor.action.revealDefinition', jump: true, aliases: ['definition'] },
  { id: 'nav.gotoImplementation', title: 'Go to Implementation', category: 'Navigate', command: 'editor.action.goToImplementation', jump: true },
  { id: 'nav.gotoTypeDeclaration', title: 'Go to Type Declaration', category: 'Navigate', command: 'editor.action.goToTypeDefinition', jump: true },
  { id: 'code.rename', title: 'Rename…', category: 'Refactor', command: 'editor.action.rename', icon: 'pencil' },
  { id: 'code.contextActions', title: 'Show Context Actions', category: 'Code', command: 'editor.action.quickFix', aliases: ['quick fix', 'lightbulb'] },
  { id: 'code.reformat', title: 'Reformat Code', category: 'Code', command: 'editor.action.formatDocument', aliases: ['format'] },
  { id: 'edit.comment', title: 'Comment with Line Comment', category: 'Code', command: 'editor.action.commentLine' },
  { id: 'edit.commentBlock', title: 'Comment with Block Comment', category: 'Code', command: 'editor.action.blockComment' },
  { id: 'edit.duplicateLine', title: 'Duplicate Line or Selection', category: 'Code', command: 'editor.action.copyLinesDownAction' },
  { id: 'edit.deleteLine', title: 'Delete Line', category: 'Code', command: 'editor.action.deleteLines' },
  { id: 'edit.moveLineUp', title: 'Move Line Up', category: 'Code', command: 'editor.action.moveLinesUpAction' },
  { id: 'edit.moveLineDown', title: 'Move Line Down', category: 'Code', command: 'editor.action.moveLinesDownAction' },
  { id: 'edit.extendSelection', title: 'Extend Selection', category: 'Edit', command: 'editor.action.smartSelect.expand' },
  { id: 'edit.shrinkSelection', title: 'Shrink Selection', category: 'Edit', command: 'editor.action.smartSelect.shrink' },
  { id: 'edit.find', title: 'Find…', category: 'Edit', command: 'actions.find', icon: 'search' },
  { id: 'edit.replace', title: 'Replace…', category: 'Edit', command: 'editor.action.startFindReplace' },
  { id: 'edit.undo', title: 'Undo', category: 'Edit', command: 'undo', icon: 'undo' },
  { id: 'edit.redo', title: 'Redo', category: 'Edit', command: 'redo' },
  { id: 'edit.cut', title: 'Cut', category: 'Edit', command: 'editor.action.clipboardCutAction' },
  { id: 'edit.copy', title: 'Copy', category: 'Edit', command: 'editor.action.clipboardCopyAction', icon: 'copy' },
  { id: 'edit.selectAll', title: 'Select All', category: 'Edit', command: 'editor.action.selectAll' },
];

export function registerEditorCommands(): void {
  for (const c of COMMANDS) {
    registerAction({
      id: c.id, title: c.title, category: c.category, icon: c.icon, aliases: c.aliases, when: 'editorFocus',
      run: () => {
        if (c.jump) nav.recordJump();
        runEditorCommand(c.id === 'code.reformat' && !EditorService.activeEditor?.getSelection()?.isEmpty() ? 'editor.action.formatSelection' : c.command);
      },
    });
  }
  registerAction({
    id: 'edit.paste', title: 'Paste', category: 'Edit', when: 'editorFocus',
    run: async () => {
      const ed = EditorService.activeEditor;
      if (!ed) return;
      ed.focus();
      try { ed.trigger('kk.action', 'type', { text: await navigator.clipboard.readText() }); } catch { notify({ kind: 'info', title: 'Paste', message: 'Clipboard access was denied — use Ctrl+V.', timeoutMs: 3000 }); }
    },
  });
}
