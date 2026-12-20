import type * as M from 'monaco-editor';
import { shouldPairAngle } from './angle';
import { intel } from './settings';
import { smartEnter } from './smartEnter';

const MAX_CHARS = 1_500_000;
const isCs = (ed: M.editor.ICodeEditor): boolean => ed.getModel()?.getLanguageId() === 'csharp';

/** Smart Enter on the focused editor. Returns false when the default Enter should run. */
export function runSmartEnter(monaco: typeof M, ed: M.editor.ICodeEditor): boolean {
  const model = ed.getModel();
  const sel = ed.getSelection();
  if (!intel().smartEnter || !model || !sel || !sel.isEmpty() || model.getValueLength() > MAX_CHARS || !isCs(ed)) return false;
  const o = model.getOptions();
  const e = smartEnter({ text: model.getValue(), offset: model.getOffsetAt(sel.getPosition()), indent: o.insertSpaces ? ' '.repeat(o.indentSize) : '\t', eol: model.getEOL() });
  if (!e) return false;
  const a = model.getPositionAt(e.start);
  const b = model.getPositionAt(e.end);
  ed.pushUndoStop();
  ed.executeEdits('kk.smartEnter', [{ range: new monaco.Range(a.lineNumber, a.column, b.lineNumber, b.column), text: e.text }], () => {
    const p = model.getPositionAt(e.caret);
    return [new monaco.Selection(p.lineNumber, p.column, p.lineNumber, p.column)];
  });
  ed.pushUndoStop();
  const p = ed.getPosition();
  if (p) ed.revealPosition(p);
  return true;
}

let registered = false;
/** Registers the Enter keybinding once for the whole app (Monaco keybindings are global, so per-editor registration would stack). */
export function registerEditingCommands(monaco: typeof M): void {
  if (registered) return;
  registered = true;
  monaco.editor.registerCommand('kk.smartEnter', () => {
    const ed = monaco.editor.getEditors().find((e) => e.hasTextFocus());
    // The trigger source must be 'keyboard' or Monaco skips auto-indent for the default Enter.
    if (ed && !runSmartEnter(monaco, ed)) ed.trigger('keyboard', 'type', { text: '\n' });
  });
  monaco.editor.addKeybindingRule({
    keybinding: monaco.KeyCode.Enter,
    command: 'kk.smartEnter',
    when: "editorTextFocus && !editorReadonly && editorLangId == 'csharp' && !suggestWidgetVisible && !inSnippetMode && !editorHasMultipleSelections",
  });
}

/**
 * Per-editor C# behaviour Monaco cannot express declaratively: context-aware `<>` pairing, type-over of the auto `>` and
 * Backspace removing an empty auto pair. Only auto-inserted `>` characters are tracked (tracked decorations), so a `>` the
 * user typed themselves is never swallowed.
 */
export function attachCSharpEditing(monaco: typeof M, ed: M.editor.IStandaloneCodeEditor): M.IDisposable {
  const coll = ed.createDecorationsCollection();
  const options: M.editor.IModelDecorationOptions = { stickiness: monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges };
  const tracked = (): M.Range[] => coll.getRanges();
  const forget = (r: M.Range): void => { coll.set(tracked().filter((x) => !x.equalsRange(r)).map((range) => ({ range, options }))); };

  // Monaco has no public on-type event, so a single-character `<` insertion is detected from the content change (not undo/redo/flush)
  // and the closer is added in a microtask (edits are not allowed while the model is notifying).
  const type = ed.onDidChangeModelContent((ev) => {
    if (ev.isUndoing || ev.isRedoing || ev.isFlush || ev.changes.length !== 1) return;
    const c = ev.changes[0];
    if (c.text !== '<' || c.rangeLength !== 0 || !intel().autoGenerics || !intel().autoBraceCompletion) return;
    queueMicrotask(() => {
      const model = ed.getModel();
      const sel = ed.getSelection();
      if (!model || !sel || !sel.isEmpty() || !isCs(ed) || model.getValueLength() > MAX_CHARS) return;
      const pos = sel.getPosition();
      if (pos.lineNumber !== c.range.startLineNumber || pos.column !== c.range.startColumn + 1 || !shouldPairAngle(model.getValue(), model.getOffsetAt(pos))) return;
      ed.executeEdits('kk.angle', [{ range: new monaco.Range(pos.lineNumber, pos.column, pos.lineNumber, pos.column), text: '>' }], [new monaco.Selection(pos.lineNumber, pos.column, pos.lineNumber, pos.column)]);
      coll.append([{ range: new monaco.Range(pos.lineNumber, pos.column, pos.lineNumber, pos.column + 1), options }]);
    });
  });

  const keys = ed.onKeyDown((e) => {
    if (coll.length === 0 || e.ctrlKey || e.altKey || e.metaKey) return;
    const model = ed.getModel();
    const sel = ed.getSelection();
    if (!model || !sel || !sel.isEmpty()) return;
    const pos = sel.getPosition();
    if (e.browserEvent.key === '>') {
      const r = tracked().find((x) => x.startLineNumber === pos.lineNumber && x.startColumn === pos.column && model.getValueInRange(x) === '>');
      if (!r) return;
      e.preventDefault();
      e.stopPropagation();
      forget(r);
      ed.setPosition({ lineNumber: pos.lineNumber, column: pos.column + 1 });
    } else if (e.keyCode === monaco.KeyCode.Backspace && !e.shiftKey) {
      const r = tracked().find((x) => x.startLineNumber === pos.lineNumber && x.startColumn === pos.column && model.getValueInRange(x) === '>');
      if (!r || pos.column < 2 || model.getValueInRange(new monaco.Range(pos.lineNumber, pos.column - 1, pos.lineNumber, pos.column)) !== '<') return;
      e.preventDefault();
      e.stopPropagation();
      forget(r);
      ed.executeEdits('kk.angle', [{ range: new monaco.Range(pos.lineNumber, pos.column - 1, pos.lineNumber, pos.column + 1), text: '' }]);
    }
  });
  const swap = ed.onDidChangeModel(() => coll.clear());
  return { dispose: () => { type.dispose(); keys.dispose(); swap.dispose(); coll.clear(); } };
}
