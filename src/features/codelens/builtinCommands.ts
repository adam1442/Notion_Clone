import { loadMonaco } from '@/features/editor/monaco/loader';
import { EditorService } from '@/features/editor/service/EditorService';
import { menuSeparator, showContextMenu } from '@/ui/menuStore';
import { registerCodeLensCommand } from './commands';
import { findBindings } from './wpfContributors';

let pointer = { x: 200, y: 200 };

/** Client commands used by the built-in contributors (the server's own commands are handled in commands.ts). */
export function registerBuiltinLensCommands(): void {
  document.addEventListener('pointerdown', (e) => { pointer = { x: e.clientX, y: e.clientY }; }, { capture: true, passive: true });
  registerCodeLensCommand('kk.codelens.noop', () => undefined);
  registerCodeLensCommand('kk.codelens.openFile', async (a) => {
    const [path, line] = a as [string, number | undefined];
    await EditorService.openFile(path, { line: line ?? 1, column: 1 });
  });
  registerCodeLensCommand('kk.codelens.showCommit', async (a) => {
    const { showCommitInLog } = await import('@/features/git/log/logStore');
    showCommitInLog(String(a[0]));
  });
  registerCodeLensCommand('kk.codelens.goToImplementations', async (a) => {
    const [uri, line, column] = a as [string, number, number];
    const monaco = await loadMonaco();
    const ed = monaco.editor.getEditors().find((e) => e.getModel()?.uri.toString() === uri);
    if (!ed) return;
    ed.setPosition({ lineNumber: line, column });
    ed.focus();
    await (ed.getAction('editor.action.peekImplementation') ?? ed.getAction('editor.action.goToImplementation'))?.run();
  });
  registerCodeLensCommand('kk.codelens.listBindings', async (a) => {
    const hits = await findBindings(String(a[0]));
    if (hits.length === 1) return void (await EditorService.openFile(hits[0].path, { line: hits[0].line, column: 1 }));
    const items = hits.slice(0, 40).map((h, i) => ({ id: `b${i}`, label: `${h.path.replace(/\\/g, '/').split('/').pop() ?? h.path}:${h.line}`, run: () => void EditorService.openFile(h.path, { line: h.line, column: 1 }) }));
    showContextMenu({ clientX: pointer.x, clientY: pointer.y, preventDefault: () => undefined, stopPropagation: () => undefined } as never, items.length ? items : [{ id: 'none', label: 'No Bindings Found', disabled: true }, menuSeparator('s')].slice(0, 1));
  });
}
