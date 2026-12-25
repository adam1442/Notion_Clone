import type * as M from 'monaco-editor';
import { classifyKind, escapeSnippet, parseSignature, planFinish, type ItemClass } from './completionPlan';
import { contextAt } from './csScan';
import { smartTypingFor } from './profiles';
import { intel } from './settings';

interface PluginItem { label: string; kind?: string; detail?: string; insertText?: string; insertTextFormat?: 'plain' | 'snippet' }

const CALLABLE = new Set(['method', 'function', 'constructor']);

/**
 * Call parentheses (and `;` after `void` calls) for completion providers that only return names, e.g. plugins: plain
 * function items of a language with a smart typing profile are finished from their `detail` signature. Items that are
 * snippets or already carry their own syntax are left alone.
 */
export function callFinisher(model: M.editor.ITextModel, position: M.IPosition, wordStart: { startLineNumber: number; startColumn: number }): (item: PluginItem, suggestion: M.languages.CompletionItem) => M.languages.CompletionItem {
  const profile = smartTypingFor(model.getLanguageId());
  let memo: { ctx: ReturnType<typeof contextAt>; after: string } | undefined;
  return (item, suggestion) => {
    const name = item.insertText ?? item.label;
    if (!profile || profile.callParentheses === false || !item.kind || !CALLABLE.has(item.kind) || item.insertTextFormat === 'snippet' || !/^[\p{L}_][\p{L}\p{N}_]*$/u.test(name) || model.getValueLength() > 1_500_000) return suggestion;
    memo ??= {
      ctx: contextAt(model.getValue(), model.getOffsetAt({ lineNumber: wordStart.startLineNumber, column: wordStart.startColumn })),
      after: model.getLineContent(position.lineNumber).slice(position.column - 1),
    };
    const cls: ItemClass = classifyKind(2);
    const plan = planFinish({ cls, name, genericHint: false, info: parseSignature(name, item.detail), typeParams: [], ctx: memo.ctx, after: memo.after, settings: { ...intel(), autoGenerics: false } });
    if (!plan) return suggestion;
    return {
      ...suggestion,
      insertText: escapeSnippet(name) + plan.suffix,
      insertTextRules: 4 /* InsertAsSnippet */,
      command: plan.insideParens ? { id: 'editor.action.triggerParameterHints', title: 'Parameter hints' } : undefined,
    };
  };
}
