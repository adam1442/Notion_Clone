import type { editor } from 'monaco-editor';
import { minimalEdit } from '@/features/history/selection';

/** Replaces the model text with `next` using one minimal, undoable edit (caret and folding survive). Returns false when unchanged. */
export function replaceModelText(model: editor.ITextModel, next: string): boolean {
  const cur = model.getValue();
  if (cur === next) return false;
  const e = minimalEdit(cur, next);
  const a = model.getPositionAt(e.start);
  const b = model.getPositionAt(e.end);
  model.pushStackElement();
  model.pushEditOperations([], [{ range: { startLineNumber: a.lineNumber, startColumn: a.column, endLineNumber: b.lineNumber, endColumn: b.column }, text: e.text }], () => null);
  model.pushStackElement();
  return true;
}
