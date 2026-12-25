import { isElement } from '@/ui/overlayDoc';
import { toolWindows } from '@/shell/toolWindows';
import { useWorkspace } from '@/state/workspace.store';
import { useLanguageServerStatus } from '@/features/lsp/stores/statusStore';
import { useGit } from '@/features/git/controller';
import { EditorService } from '@/features/editor/service/EditorService';
import { useDebug } from '@/features/debug/state';
import { contextKeys } from './contextKeys';

let lastTw: string | null = null;

/** `toolWindowFocus:<id>` context keys for one document (the main window or a floating tool window). */
export function trackToolWindowFocus(doc: Document): () => void {
  const onFocus = (e: FocusEvent): void => {
    const t = isElement(e.target) ? e.target : null;
    const section = t?.closest('section.tw');
    const label = section?.getAttribute('aria-label');
    const id = label ? toolWindows.list().find((d) => d.title === label)?.id ?? null : null;
    if (id === lastTw) return;
    if (lastTw) contextKeys.set(`toolWindowFocus:${lastTw}`, false);
    if (id) contextKeys.set(`toolWindowFocus:${id}`, true);
    contextKeys.set('explorerFocus', id === 'explorer');
    contextKeys.set('terminalFocus', id === 'terminal');
    lastTw = id;
  };
  doc.addEventListener('focusin', onFocus);
  return () => doc.removeEventListener('focusin', onFocus);
}

/** Keeps the documented context keys current: hasWorkspace, hasSolution, languageServerReady, inGitRepo, debuggingActive, debugPaused, hasEditor, editorReadonly, toolWindowFocus:<id>, explorerFocus, terminalFocus. */
export function installContextKeySync(): () => void {
  const offs: Array<() => void> = [];
  const ws = (): void => {
    const s = useWorkspace.getState();
    contextKeys.set('hasWorkspace', s.kind !== 'none');
    contextKeys.set('hasSolution', s.kind === 'solution' || s.kind === 'project');
  };
  ws();
  offs.push(useWorkspace.subscribe(ws));
  contextKeys.set('languageServerReady', useLanguageServerStatus.getState().state === 'ready');
  offs.push(useLanguageServerStatus.subscribe((s) => contextKeys.set('languageServerReady', s.state === 'ready')));
  contextKeys.set('inGitRepo', useGit.getState().root !== null);
  offs.push(useGit.subscribe((s) => contextKeys.set('inGitRepo', s.root !== null)));
  const dbg = (): void => {
    const st = useDebug.getState().status;
    contextKeys.set('debuggingActive', st !== 'idle');
    contextKeys.set('debugPaused', st === 'paused');
  };
  dbg();
  offs.push(useDebug.subscribe(dbg));
  contextKeys.set('popupOpen', false);
  contextKeys.set('searchEverywhereOpen', false);
  contextKeys.set('hasEditor', EditorService.activePath !== null);
  const a = EditorService.onDidChangeActive(() => contextKeys.set('hasEditor', EditorService.activePath !== null));
  offs.push(a);
  const c = EditorService.registerEditorContribution((ed, monaco) => {
    const set = (): void => void contextKeys.set('editorReadonly', !!ed.getOption(monaco.editor.EditorOption.readOnly));
    return ed.onDidFocusEditorText(set);
  });
  offs.push(() => c.dispose());

  offs.push(trackToolWindowFocus(document));
  return () => offs.forEach((f) => f());
}
