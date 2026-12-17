import { EditorService } from '@/features/editor/service/EditorService';
import { listDocs } from '@/features/editor/service/documents';
import { registerEditorMenuContributor } from '@/features/editor/monaco/editorMenu';
import { showContextMenu, type MenuItem } from '@/ui/menuStore';
import { useBreakpoints, type Breakpoint } from './breakpoints';
import { currentCaps, support, useDebug } from './state';
import { debugPathKey } from './paths';
import { wordAt } from './expression';
import { useDebugUi } from './uiStore';
import { useWatches } from './watches';
import { DebugSession } from './session';
import './debug.css';

/** Gutter glyph class + tooltip for one breakpoint: verified / pending / conditional / log point / disabled / muted. */
export function describeBreakpoint(b: Breakpoint, muted: boolean): { cls: string; tip: string } {
  const lines: string[] = [];
  if (b.condition) lines.push(`Condition: \`${b.condition}\``);
  if (b.hitCondition) lines.push(`Hit count: \`${b.hitCondition}\``);
  if (b.logMessage) lines.push(`Log point (does not stop): "${b.logMessage}"`);
  if (b.logMessage && currentCaps().supportsLogPoints !== true && Object.keys(currentCaps()).length) lines.push('**Not set:** this adapter does not support log points.');
  if (b.message) lines.push(b.message);
  const head = muted ? 'Breakpoints are muted' : !b.enabled ? 'Disabled breakpoint' : b.logMessage ? 'Log point' : b.condition || b.hitCondition ? 'Conditional breakpoint' : b.verified ? 'Verified breakpoint' : 'Unverified breakpoint (set when a session starts)';
  const cls = muted ? 'debug-bp-muted' : !b.enabled ? 'debug-bp-disabled' : b.logMessage ? 'debug-bp-log' : b.condition || b.hitCondition ? 'debug-bp-conditional' : b.verified ? '' : 'debug-bp-pending';
  return { cls: `debug-bp ${cls}`.trim(), tip: [`**${head}**`, ...lines].join('\n\n') };
}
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
  EditorService.registerEditorContribution((ed, monaco) => {
    ed.updateOptions({ glyphMargin: true });
    const coll = ed.createDecorationsCollection();
    let ids: string[] = [];
    const path = (): string | undefined => listDocs().find((d) => d.model === ed.getModel())?.path;
    const draw = (): void => {
      const p = path(); const model = ed.getModel();
      if (!p || !model) { ids = []; coll.clear(); return; }
      const st = useBreakpoints.getState();
      const list = st.items.filter((b) => debugPathKey(b.path) === debugPathKey(p) && b.line <= model.getLineCount());
      ids = list.map((b) => b.id);
      const debug = useDebug.getState(); const frame = debug.status === 'paused' ? debug.frames.find((f) => f.id === debug.frameId) : undefined;
      const active = !!frame?.source?.path && debugPathKey(frame.source.path) === debugPathKey(p) && frame.line > 0 && frame.line <= model.getLineCount();
      coll.set([...list.map((b) => { const d = describeBreakpoint(b, st.muted); return { range: new monaco.Range(b.line, 1, b.line, 1), options: { isWholeLine: true, glyphMarginClassName: d.cls, glyphMarginHoverMessage: { value: d.tip }, stickiness: monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges } }; }),
        ...(active && frame ? [{ range: new monaco.Range(frame.line, 1, frame.line, 1), options: { isWholeLine: true, className: 'debug-current-line', glyphMarginClassName: 'debug-current-glyph' } }] : [])]);
    };
    const offs = [useBreakpoints.subscribe(draw), useDebug.subscribe((s, prev) => { if (s.status !== prev.status || s.frameId !== prev.frameId || s.frames !== prev.frames) draw(); })];
    const disposables = [ed.onDidChangeModel(draw), ed.onMouseDown((e) => {
      if (e.target.type !== monaco.editor.MouseTargetType.GUTTER_GLYPH_MARGIN || !e.target.position) return;
      const p = path(); if (!p) return; const line = e.target.position.lineNumber; const st = useBreakpoints.getState();
      if (e.event.rightButton) {
        const b = st.items.find((x) => debugPathKey(x.path) === debugPathKey(p) && x.line === line);
        const menu: MenuItem[] = b
          ? [{ id: 'edit', label: 'Edit Breakpoint…', run: () => useDebugUi.getState().editBreakpoint(b.id) },
            { id: 'disable', label: b.enabled ? 'Disable Breakpoint' : 'Enable Breakpoint', run: () => st.update(b.id, { enabled: !b.enabled, verified: false }) },
            { id: 'remove', label: 'Remove Breakpoint', run: () => st.remove([b.id]) },
            { id: 'sep', label: '', separator: true },
            { id: 'all', label: 'View All Breakpoints…', run: () => useDebugUi.getState().openBreakpoints() }]
          : [{ id: 'add', label: 'Add Line Breakpoint', run: () => st.toggle(p, line) },
            ...(support(currentCaps(), 'supportsConditionalBreakpoints') !== 'no' ? [{ id: 'cond', label: 'Add Conditional Breakpoint…', run: () => useDebugUi.getState().editBreakpoint(st.ensure(p, line)) }] : []),
            ...(support(currentCaps(), 'supportsLogPoints') !== 'no' ? [{ id: 'log', label: 'Add Log Point…', run: () => { const id = st.ensure(p, line); st.update(id, { logMessage: '' }); useDebugUi.getState().editBreakpoint(id); } }] : [])];
        showContextMenu({ clientX: e.event.posx, clientY: e.event.posy, preventDefault: () => e.event.preventDefault() }, menu);
      } else if (e.event.leftButton) st.toggle(p, line);
    }), ed.onDidChangeModelContent(() => {
      const ranges = ids.map((id, i) => ({ id, line: coll.getRange(i)?.startLineNumber }));
      for (const r of ranges) { const b = useBreakpoints.getState().items.find((x) => x.id === r.id); if (b && r.line && b.line !== r.line) useBreakpoints.getState().update(r.id, { line: r.line, verified: false }); }
    })];
    draw();
    return { dispose: () => { offs.forEach((o) => o()); disposables.forEach((d) => d.dispose()); coll.clear(); } };
  });
}
