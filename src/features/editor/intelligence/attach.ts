import type * as M from 'monaco-editor';
import { shouldPairAngle } from './angle';
import { completeStatement } from './completeStatement';
import { braceStyleOf, onDidChangeSmartTyping, smartTypingFor, type SmartTypingProfile } from './profiles';
import { intel } from './settings';
import { smartEnter, type EnterEdit, type EnterInput } from './smartEnter';
import { planSemicolon } from './smartSemicolon';

const MAX_CHARS = 1_500_000;
const profileOf = (ed: M.editor.ICodeEditor): SmartTypingProfile | undefined => smartTypingFor(ed.getModel()?.getLanguageId());

function runEdit(monaco: typeof M, ed: M.editor.ICodeEditor, source: string, make: (i: EnterInput) => EnterEdit | null): boolean {
  const model = ed.getModel();
  const sel = ed.getSelection();
  const profile = profileOf(ed);
  if (!model || !sel || !sel.isEmpty() || !profile || profile.smartEnter === false || model.getValueLength() > MAX_CHARS) return false;
  const o = model.getOptions();
  const e = make({ text: model.getValue(), offset: model.getOffsetAt(sel.getPosition()), indent: o.insertSpaces ? ' '.repeat(o.indentSize) : '\t', eol: model.getEOL(), braceStyle: braceStyleOf(profile) });
  if (!e) return false;
  const a = model.getPositionAt(e.start);
  const b = model.getPositionAt(e.end);
  ed.pushUndoStop();
  ed.executeEdits(source, [{ range: new monaco.Range(a.lineNumber, a.column, b.lineNumber, b.column), text: e.text }], () => {
    const p = model.getPositionAt(e.caret);
    return [new monaco.Selection(p.lineNumber, p.column, p.lineNumber, p.column)];
  });
  ed.pushUndoStop();
  const p = ed.getPosition();
  if (p) ed.revealPosition(p);
  return true;
}

/** Smart Enter on the focused editor. Returns false when the default Enter should run. */
export function runSmartEnter(monaco: typeof M, ed: M.editor.ICodeEditor): boolean {
  return intel().smartEnter && runEdit(monaco, ed, 'kk.smartEnter', smartEnter);
}

let registered = false;
/** Registers the keybindings once for the whole app (Monaco keybindings are global, so per-editor registration would stack). */
export function registerEditingCommands(monaco: typeof M): void {
  if (registered) return;
  registered = true;
  const focused = (): M.editor.ICodeEditor | undefined => monaco.editor.getEditors().find((e) => e.hasTextFocus());
  monaco.editor.registerCommand('kk.smartEnter', () => {
    const ed = focused();
    // The trigger source must be 'keyboard' or Monaco skips auto-indent for the default Enter.
    if (ed && !runSmartEnter(monaco, ed)) ed.trigger('keyboard', 'type', { text: '\n' });
  });
  monaco.editor.registerCommand('kk.completeStatement', () => {
    const ed = focused();
    if (ed && !runEdit(monaco, ed, 'kk.completeStatement', completeStatement)) ed.trigger('keyboard', 'editor.action.insertLineAfter', {});
  });
  monaco.editor.addKeybindingRule({
    keybinding: monaco.KeyCode.Enter,
    command: 'kk.smartEnter',
    when: 'editorTextFocus && !editorReadonly && kkSmartTyping && !suggestWidgetVisible && !inSnippetMode && !editorHasMultipleSelections',
  });
  monaco.editor.addKeybindingRule({
    keybinding: monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.Enter,
    command: 'kk.completeStatement',
    when: 'editorTextFocus && !editorReadonly && kkSmartTyping && !editorHasMultipleSelections',
  });
}

const trackers = new WeakMap<M.editor.ICodeEditor, (column: number, ch: '>' | ';') => void>();

/**
 * Called after a completion inserted its closers: remembers the auto `>` / `;` around the caret so that typing them again
 * moves over (or keeps) them instead of producing `List<int>>` or `();;`.
 */
export function trackCompletionClosers(ed: M.editor.ICodeEditor, suffix: string): void {
  const track = trackers.get(ed);
  const model = ed.getModel();
  const pos = ed.getPosition();
  if (!track || !model || !pos) return;
  const line = model.getLineContent(pos.lineNumber);
  if (suffix.includes('<$1>')) {
    const i = line.indexOf('>', pos.column - 1);
    if (i >= 0) track(i + 1, '>');
  }
  if (suffix.includes(';')) {
    const i = line[pos.column - 2] === ';' ? pos.column - 2 : line.indexOf(';', pos.column - 1);
    if (i >= 0) track(i + 1, ';');
  }
}

/**
 * Per-editor behaviour Monaco cannot express declaratively, for every language with a smart typing profile: context-aware
 * `<>` pairing, type-over of auto `>` / `;`, smart semicolon and Tab-out. Only auto-inserted characters are tracked
 * (tracked decorations), so a `>` the user typed themselves is never swallowed.
 */
export function attachSmartTyping(monaco: typeof M, ed: M.editor.IStandaloneCodeEditor): M.IDisposable {
  const coll = ed.createDecorationsCollection();
  const options: M.editor.IModelDecorationOptions = { stickiness: monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges };
  const tracked = (): M.Range[] => coll.getRanges();
  const forget = (r: M.Range): void => { coll.set(tracked().filter((x) => !x.equalsRange(r)).map((range) => ({ range, options }))); };
  const track = (line: number, column: number): void => { coll.append([{ range: new monaco.Range(line, column, line, column + 1), options }]); };
  const trackedAt = (line: number, column: number, ch: string): M.Range | undefined =>
    tracked().find((x) => x.startLineNumber === line && x.startColumn === column && ed.getModel()?.getValueInRange(x) === ch);
  trackers.set(ed, (column) => { const p = ed.getPosition(); if (p) track(p.lineNumber, column); });

  const enabled = ed.createContextKey<boolean>('kkSmartTyping', false);
  const refresh = (): void => enabled.set(!!profileOf(ed));
  refresh();

  // Monaco has no public on-type event for the change itself, so a single-character `<` insertion is detected from the
  // content change (not undo/redo/flush) and the closer is added in a microtask (no edits while the model is notifying).
  const type = ed.onDidChangeModelContent((ev) => {
    if (ev.isUndoing || ev.isRedoing || ev.isFlush || ev.changes.length !== 1) return;
    const c = ev.changes[0];
    if (c.text !== '<' || c.rangeLength !== 0 || !profileOf(ed)?.angleBrackets || !intel().autoGenerics || !intel().autoBraceCompletion) return;
    queueMicrotask(() => {
      const model = ed.getModel();
      const sel = ed.getSelection();
      if (!model || !sel || !sel.isEmpty() || model.getValueLength() > MAX_CHARS) return;
      const pos = sel.getPosition();
      if (pos.lineNumber !== c.range.startLineNumber || pos.column !== c.range.startColumn + 1 || !shouldPairAngle(model.getValue(), model.getOffsetAt(pos))) return;
      ed.executeEdits('kk.angle', [{ range: new monaco.Range(pos.lineNumber, pos.column, pos.lineNumber, pos.column), text: '>' }], [new monaco.Selection(pos.lineNumber, pos.column, pos.lineNumber, pos.column)]);
      track(pos.lineNumber, pos.column);
    });
  });

  // `count < |>` / `i <=|>`: it was a comparison after all, so take the auto `>` back.
  const typed = (ed as unknown as { onDidType(l: (text: string) => void): M.IDisposable }).onDidType((text) => {
    if (coll.length === 0 || !/^[ =<\d-]$/.test(text)) return;
    const model = ed.getModel();
    const pos = ed.getPosition();
    if (!model || !pos) return;
    const r = trackedAt(pos.lineNumber, pos.column, '>');
    if (!r || model.getLineContent(pos.lineNumber).slice(pos.column - 3, pos.column - 1) !== `<${text}`) return;
    forget(r);
    ed.executeEdits('kk.angle', [{ range: r, text: '' }]);
  });

  const busy = (): { suggest: boolean; snippet: boolean } => ({
    suggest: !!(ed.getContribution('editor.contrib.suggestController') as unknown as { model?: { state: number } } | null)?.model?.state,
    snippet: !!(ed.getContribution('snippetController2') as unknown as { isInSnippet?(): boolean } | null)?.isInSnippet?.(),
  });

  const keys = ed.onKeyDown((e) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const profile = profileOf(ed);
    const model = ed.getModel();
    const sel = ed.getSelection();
    if (!profile || !model || !sel || !sel.isEmpty() || (ed.getSelections()?.length ?? 1) > 1 || ed.getOption(monaco.editor.EditorOption.readOnly)) return;
    const pos = sel.getPosition();
    const key = e.browserEvent.key;
    const consume = (): void => { e.preventDefault(); e.stopPropagation(); };

    if (key === '>') {
      const r = trackedAt(pos.lineNumber, pos.column, '>');
      if (!r) return;
      consume();
      forget(r);
      ed.setPosition({ lineNumber: pos.lineNumber, column: pos.column + 1 });
    } else if (key === ';') {
      // With the suggest list open `;` is a commit character: leave it to Monaco.
      if (busy().suggest || model.getValueLength() > MAX_CHARS) return;
      const own = pos.column > 1 ? trackedAt(pos.lineNumber, pos.column - 1, ';') : undefined;
      const move = own || profile.smartSemicolon === false || !intel().smartSemicolon ? null : planSemicolon(model.getValue(), model.getOffsetAt(pos));
      if (!own && !move) return;
      consume();
      let at: M.Position = pos;
      let remove: M.IRange | undefined;
      if (own) {
        forget(own);
        at = new monaco.Position(pos.lineNumber, pos.column - 1);
        remove = own;
      } else if (move) {
        at = model.getPositionAt(move.at);
        if (move.remove) remove = new monaco.Range(at.lineNumber, at.column, at.lineNumber, at.column + move.remove);
      }
      ed.pushUndoStop();
      if (remove) ed.executeEdits('kk.semicolon', [{ range: remove, text: '' }]);
      ed.setPosition(at);
      // Typed through the keyboard pipeline so that format-on-`;` runs.
      ed.trigger('keyboard', 'type', { text: ';' });
    } else if (e.keyCode === monaco.KeyCode.Backspace && !e.shiftKey) {
      const r = trackedAt(pos.lineNumber, pos.column, '>');
      if (!r || pos.column < 2 || model.getValueInRange(new monaco.Range(pos.lineNumber, pos.column - 1, pos.lineNumber, pos.column)) !== '<') return;
      consume();
      forget(r);
      ed.executeEdits('kk.angle', [{ range: new monaco.Range(pos.lineNumber, pos.column - 1, pos.lineNumber, pos.column + 1), text: '' }]);
    } else if (e.keyCode === monaco.KeyCode.Tab && !e.shiftKey && intel().tabOut) {
      const line = model.getLineContent(pos.lineNumber);
      const next = line[pos.column - 1];
      if (!next || !line.slice(0, pos.column - 1).trim()) return;
      const closer = ')]"\''.includes(next) || (next === '>' && !!trackedAt(pos.lineNumber, pos.column, '>'));
      if (!closer) return;
      const state = busy();
      if (state.suggest || state.snippet) return;
      consume();
      ed.setPosition({ lineNumber: pos.lineNumber, column: pos.column + 1 });
    }
  });
  const swap = ed.onDidChangeModel(() => { coll.clear(); refresh(); });
  const lang = ed.onDidChangeModelLanguage(refresh);
  const profiles = onDidChangeSmartTyping(refresh);
  return { dispose: () => { for (const d of [type, typed, keys, swap, lang, profiles]) d.dispose(); trackers.delete(ed); coll.clear(); } };
}
