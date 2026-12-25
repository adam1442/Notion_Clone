import type * as M from 'monaco-editor';
import { fromLspRangeIn } from '@/features/lsp/adapters/convert';
import type { Command, CompletionItem } from '@/features/lsp/types';
import { escapeSnippet, parseSignature, parseTypeParams, planFinish, type ItemClass, type Plan, type SymbolInfo } from './completionPlan';
import { dropDuplicateUsings, existingUsings, parseComplexEdit, shapeComplex, toSnippet, type ComplexEdit } from './complexEdit';
import { contextAt, type CaretContext } from './csScan';
import { intel } from './settings';

/** Per-completion-item bookkeeping shared by the provider (resolve) and the accept command. */
export interface ItemState {
  orig: CompletionItem;
  model: M.editor.ITextModel;
  cls: ItemClass;
  /** Plain text Monaco inserts for this item (before any finishing). */
  name: string;
  genericHint: boolean;
  /** The listed edit is a no-op placeholder; the real edit comes from `completionItem/resolve`. */
  deferred: boolean;
  /** Server snippet items are never rewritten. */
  snippetItem: boolean;
  /** Request-time start of the word being completed. */
  wordStart: M.IPosition;
  getCtx(): { ctx: CaretContext; after: string } | null;
  resolving?: Promise<void>;
  /** Accepted before the resolve result arrived → the accept command must finish the job. */
  acceptedUnresolved: boolean;
  /** Resolve result was already folded into the Monaco item (so Monaco's own insertion is final). */
  baked: boolean;
  plan: Plan | null;
  /**
   * Finishing baked into the item when it was *listed*, before any signature is known. Roslyn only sends signatures through
   * `completionItem/resolve`, which is slow for framework / package symbols (XML documentation), so it can not be waited for.
   */
  provisional: Plan | null;
  complex: ComplexEdit | null;
  info: SymbolInfo | null;
  typeParams: string[];
  serverCommand?: Command;
}

const mdText = (d: unknown): string => (typeof d === 'string' ? d : d && typeof d === 'object' && 'value' in d ? String((d as { value: unknown }).value) : '');

export interface SnippetController {
  insert(template: string, opts?: { overwriteBefore?: number; overwriteAfter?: number; adjustWhitespace?: boolean; undoStopBefore?: boolean; undoStopAfter?: boolean }): void;
}

/** Context (statement prefix, rest of line) for a word starting at `wordStart` in `model`; null for large documents. */
export function buildCtx(model: M.editor.ITextModel, wordStart: M.IPosition, cursor: M.IPosition): { ctx: CaretContext; after: string } | null {
  if (model.getValueLength() > 1_500_000) return null;
  const text = model.getValue();
  return { ctx: contextAt(text, model.getOffsetAt(wordStart)), after: model.getLineContent(cursor.lineNumber).slice(cursor.column - 1) };
}

/**
 * Folds a `completionItem/resolve` result into the Monaco item *before* the user accepts it, so Monaco's own (single undo step)
 * insertion is already the final text. Monaco captures the replace range when the item is created, so a longer range (override
 * starts at the `override` keyword) is expressed as an additional edit that deletes the text before the typed word.
 */
export function applyResolved(monaco: typeof M, st: ItemState, item: M.languages.CompletionItem, r: CompletionItem | null): void {
  const rules = monaco.languages.CompletionItemInsertTextRule;
  if (r) {
    const doc = mdText(r.documentation);
    if (doc) item.documentation = { value: doc };
    if (r.detail) item.detail = r.detail;
    if (r.command && !parseComplexEdit(r.command)) st.serverCommand = r.command;
    if (r.additionalTextEdits) {
      const have = existingUsings((n) => st.model.getLineContent(n), st.model.getLineCount());
      item.additionalTextEdits = dropDuplicateUsings(r.additionalTextEdits.map((e) => ({ range: { ...fromLspRangeIn(st.model, e.range) }, text: e.newText })), have);
    }
  }
  st.complex = parseComplexEdit(r?.command) ?? parseComplexEdit(st.orig.command);
  const docText = r ? mdText(r.documentation) : '';
  st.info = parseSignature(st.name, docText, r?.detail, st.orig.detail, st.orig.labelDetails?.detail, st.orig.label);
  st.typeParams = parseTypeParams(st.name, docText, r?.detail, st.orig.detail);
  if (st.acceptedUnresolved) return; // the accept command applies the edit itself

  if (st.complex) {
    const ce = st.complex;
    const rg = fromLspRangeIn(st.model, ce.range);
    const sameLine = rg.startLineNumber === st.wordStart.lineNumber && rg.endLineNumber === rg.startLineNumber;
    if (sameLine && rg.startColumn <= st.wordStart.column) {
      const sh = shapeComplex(ce, st.model.getOffsetAt({ lineNumber: rg.startLineNumber, column: rg.startColumn }));
      item.insertText = toSnippet(sh);
      item.insertTextRules = rules.InsertAsSnippet | rules.KeepWhitespace;
      const before: M.languages.TextEdit[] = rg.startColumn < st.wordStart.column ? [{ range: { startLineNumber: rg.startLineNumber, startColumn: rg.startColumn, endLineNumber: rg.startLineNumber, endColumn: st.wordStart.column }, text: '' }] : [];
      item.additionalTextEdits = [...before, ...(item.additionalTextEdits ?? [])];
      st.baked = true;
    }
    return;
  }
  if (st.cls !== 'other' && !st.deferred && !st.snippetItem) {
    const c = st.getCtx();
    st.plan = c ? finalPlan(st, c) : null;
    if (st.plan) {
      item.insertText = escapeSnippet(st.name) + st.plan.suffix;
      item.insertTextRules = (item.insertTextRules ?? 0) | rules.InsertAsSnippet;
    } else if (st.provisional) {
      // The signature shows nothing should be added after all (e.g. a `void` method group).
      item.insertText = st.name;
      item.insertTextRules = (item.insertTextRules ?? 0) & ~rules.InsertAsSnippet;
    }
    st.baked = true;
    return;
  }
  st.baked = !st.deferred;
}

function finalPlan(st: ItemState, c: { ctx: CaretContext; after: string }): Plan | null {
  return planFinish({ cls: st.cls, name: st.name, genericHint: st.genericHint, info: st.info, typeParams: st.typeParams, ctx: c.ctx, after: c.after, settings: intel() });
}

/** Adds `()` / `<>` to a freshly listed item so that accepting it never depends on how fast the server resolves it. */
export function applyProvisional(monaco: typeof M, st: ItemState, item: M.languages.CompletionItem): void {
  if (st.cls === 'other' || st.deferred || st.snippetItem) return;
  const c = st.getCtx();
  // After `+=` / `-=` a method name is nearly always an event handler (method group): wait for the signature there.
  if (!c || /[+-]=\s*(?:[\p{L}\p{N}_]+\??\.)*$/u.test(c.ctx.prefix)) return;
  st.provisional = finalPlan(st, c);
  if (!st.provisional) return;
  item.insertText = escapeSnippet(st.name) + st.provisional.suffix;
  item.insertTextRules = (item.insertTextRules ?? 0) | monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet;
}

/** Text a finishing suffix leaves in the document, and where its caret lands. */
export function renderSuffix(suffix: string): { text: string; caret: number } {
  const stop = suffix.indexOf('$1') >= 0 ? '$1' : '$0';
  const at = suffix.indexOf(stop);
  const text = suffix.replace(/\$\d/g, '');
  return { text, caret: at < 0 ? text.length : suffix.slice(0, at).replace(/\$\d/g, '').length };
}

/** Column (1-based) of the `)` closing the `(` at index `open` of `line`, ignoring strings and characters; 0 if absent. */
export function closingParenColumn(line: string, open: number): number {
  let depth = 0;
  let quote = '';
  for (let i = open; i < line.length; i++) {
    const c = line[i];
    if (quote) {
      if (c === '\\') i++;
      else if (c === quote) quote = '';
    } else if (c === '"' || c === "'") quote = c;
    else if (c === '(') depth++;
    else if (c === ')' && --depth === 0) return i + 1;
  }
  return 0;
}

/**
 * Called right after Monaco inserted a provisional `name()`. Remembers where it went (a `using` may be added above later) and
 * returns the function that corrects it once the signature is known: caret behind `()` for parameterless calls, `;`, `<>`.
 */
export function anchorProvisional(ed: M.editor.ICodeEditor, st: ItemState): (() => boolean) | null {
  const model = ed.getModel();
  const pos = ed.getPosition();
  if (!model || model !== st.model || !pos || !st.provisional) return null;
  const before = renderSuffix(st.provisional.suffix);
  const startColumn = pos.column - before.caret - st.name.length;
  if (startColumn < 1) return null;
  const range = { startLineNumber: pos.lineNumber, startColumn, endLineNumber: pos.lineNumber, endColumn: startColumn + st.name.length + before.text.length };
  if (model.getValueInRange(range) !== st.name + before.text) return null;
  // NeverGrowsWhenTypingAtEdges (1): the anchor keeps covering exactly what was inserted.
  const anchor = ed.createDecorationsCollection([{ range, options: { stickiness: 1 } }]);

  /** Returns true when the caret was moved out of the parentheses. */
  return () => {
    const at = anchor.getRange(0);
    anchor.clear();
    const caret = ed.getPosition();
    const c = st.getCtx();
    if (!at || !caret || !c || ed.getModel() !== model) return false;
    const plan = finalPlan(st, c);
    st.plan = plan;
    if (plan?.suffix === st.provisional?.suffix) return false;
    const after = renderSuffix(plan?.suffix ?? '');
    const suffixStart = at.startColumn + st.name.length;
    const untouched = model.getValueInRange(at) === st.name + before.text && caret.lineNumber === at.startLineNumber && caret.column === suffixStart + before.caret;
    if (untouched) {
      const suffixRange = { startLineNumber: at.startLineNumber, startColumn: suffixStart, endLineNumber: at.startLineNumber, endColumn: at.endColumn };
      ed.setSelection(suffixRange);
      const snip = plan ? snippetsOf(ed) : null;
      if (snip) snip.insert(plan!.suffix, { overwriteBefore: 0, overwriteAfter: 0, adjustWhitespace: false, undoStopBefore: false });
      else {
        ed.executeEdits('kk.completion.refine', [{ range: suffixRange, text: after.text }]);
        ed.setPosition({ lineNumber: at.startLineNumber, column: suffixStart + after.caret });
      }
      return !plan?.insideParens;
    }
    // Arguments are already being typed: the only safe late addition is the `;` behind the closing parenthesis.
    if (!plan?.suffix.endsWith(';')) return false;
    const line = model.getLineContent(at.startLineNumber);
    if (!line.startsWith(st.name + '(', at.startColumn - 1)) return false;
    const close = closingParenColumn(line, suffixStart - 1);
    if (!close || line.slice(close).trim() || (caret.lineNumber === at.startLineNumber && caret.column > close)) return false;
    ed.executeEdits('kk.completion.semicolon', [{ range: { startLineNumber: at.startLineNumber, startColumn: close + 1, endLineNumber: at.startLineNumber, endColumn: close + 1 }, text: ';' }]);
    return false;
  };
}

const snippetsOf = (ed: M.editor.ICodeEditor): SnippetController | null => ed.getContribution<M.editor.IEditorContribution & SnippetController>('snippetController2');

/**
 * Accept-time fallback for items accepted before their resolve result arrived. Runs after Monaco's own insertion; applies the
 * server's complex edit, or the parentheses / generic / semicolon suffix, to the live document. Aborts when the user typed in
 * the meantime (a commit character, fast typing) rather than guessing.
 */
export function finishAfterAccept(ed: M.editor.ICodeEditor, st: ItemState, lineAtAccept: string): void {
  const model = ed.getModel();
  if (!model || model !== st.model) return;
  const cur = ed.getPosition();
  // Edits elsewhere (an added `using`) are fine; typing on the line in the meantime is not.
  if (!cur || model.getLineContent(cur.lineNumber) !== lineAtAccept) return;
  if (st.complex) {
    const rg = fromLspRangeIn(model, st.complex.range);
    const sh = shapeComplex(st.complex, model.getOffsetAt({ lineNumber: rg.startLineNumber, column: rg.startColumn }));
    const end = rg.endLineNumber === cur.lineNumber && rg.endColumn <= cur.column ? cur : { lineNumber: rg.endLineNumber, column: rg.endColumn };
    const range = { startLineNumber: rg.startLineNumber, startColumn: rg.startColumn, endLineNumber: end.lineNumber, endColumn: end.column };
    const snip = snippetsOf(ed);
    if (snip && rg.startLineNumber === cur.lineNumber && end.lineNumber === cur.lineNumber && end.column === cur.column) {
      snip.insert(toSnippet(sh), { overwriteBefore: cur.column - rg.startColumn, overwriteAfter: 0, adjustWhitespace: false });
    } else {
      const startOff = model.getOffsetAt({ lineNumber: range.startLineNumber, column: range.startColumn });
      ed.executeEdits('kk.completion.complex', [{ range, text: sh.text }], () => {
        const p = model.getPositionAt(startOff + (sh.caret >= 0 ? sh.caret : sh.text.length));
        return [{ selectionStartLineNumber: p.lineNumber, selectionStartColumn: p.column, positionLineNumber: p.lineNumber, positionColumn: p.column }] as never;
      });
    }
    return;
  }
  if (st.cls === 'other' || st.deferred || st.snippetItem) return;
  const startCol = cur.column - st.name.length;
  if (startCol < 1 || model.getValueInRange({ startLineNumber: cur.lineNumber, startColumn: startCol, endLineNumber: cur.lineNumber, endColumn: cur.column }) !== st.name) return;
  const c = buildCtx(model, { lineNumber: cur.lineNumber, column: startCol }, cur);
  if (!c) return;
  const plan = planFinish({ cls: st.cls, name: st.name, genericHint: st.genericHint, info: st.info, typeParams: st.typeParams, ctx: c.ctx, after: c.after, settings: intel() });
  if (!plan) return;
  st.plan = plan;
  snippetsOf(ed)?.insert(plan.suffix, { overwriteBefore: 0, overwriteAfter: 0, adjustWhitespace: false });
}
