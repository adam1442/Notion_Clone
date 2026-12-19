import { EditorService } from '@/features/editor/service/EditorService';
import { listDocs } from '@/features/editor/service/documents';
import { registerEditorMenuContributor } from '@/features/editor/monaco/editorMenu';
import { showContextMenu, type MenuItem } from '@/ui/menuStore';
import { useBreakpoints } from './breakpoints';
import { installBreakpointGutter } from './bpGutter';
import { currentCaps, support, useDebug } from './state';
import { debugPathKey } from './paths';
import { wordAt } from './expression';
import { useDebugUi } from './uiStore';
import { useWatches } from './watches';
import { DebugSession } from './session';
import './debug.css';

export function selectionOrWord(): string | undefined {
  const ed = EditorService.activeEditor; const model = ed?.getModel(); const pos = ed?.getPosition(); if (!ed || !model || !pos) return undefined;
  const sel = ed.getSelection();
  if (sel && !sel.isEmpty()) return model.getValueInRange(sel).trim().slice(0, 300) || undefined;
  return wordAt(model.getLineContent(pos.lineNumber), pos.column - 1) ?? undefined;
}
export function addSelectionToWatches(): void { const e = selectionOrWord(); if (e) { useWatches.getState().add(e); useDebugUi.getState().setTab('watches'); } }
export function editBreakpointAtCaret(): void {
  const p = EditorService.activePath; const line = EditorService.activeEditor?.getPosition()?.lineNumber; if (!p || !line) return;
  useDebugUi.getState().editBreakpoint(useBreakpoints.getState().ensure(p, line));
}
export function toggleCurrent(): void { const p = EditorService.activePath; const line = EditorService.activeEditor?.getPosition()?.lineNumber; if (p && line) useBreakpoints.getState().toggle(p, line); }

export function installDebugEditor(): void {
  registerEditorMenuContributor((ed) => {
    const paused = useDebug.getState().status === 'paused'; const word = selectionOrWord();
    const items: MenuItem[] = [
      { id: 'debug.toggleBreakpoint', label: 'Toggle Line Breakpoint', disabled: !ed.getPosition(), run: toggleCurrent },
      { id: 'debug.editBreakpoint', label: 'Edit Breakpoint…', disabled: !ed.getPosition(), run: editBreakpointAtCaret },
      { id: 'debug.sep1', label: '', separator: true },
      { id: 'debug.addToWatches', label: 'Add to Watches', disabled: !word, run: addSelectionToWatches },
      { id: 'debug.evaluate', label: 'Evaluate Expression…', disabled: !paused, run: () => useDebugUi.getState().openEval(word) },
      { id: 'debug.sep2', label: '', separator: true },
      { id: 'debug.runToCursor', label: 'Run to Cursor', run: () => void DebugSession.runToCursor(false) },
      { id: 'debug.forceRunToCursor', label: 'Force Run to Cursor', run: () => void DebugSession.runToCursor(true) },
    ];
    return [{ id: 'debug.menu', label: 'Debug', submenu: items }];
  });
  installBreakpointGutter();
}
