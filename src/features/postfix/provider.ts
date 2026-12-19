import type * as M from 'monaco-editor';
import { getSetting } from '@/features/settings/api';
import { useSettings } from '@/state/settings.store';
import { EditorService } from '@/features/editor/service/EditorService';
import { inNonCode } from './csLex';
import { scanExpression } from './exprScan';
import { appliesTo, inferKinds } from './exprKind';
import { activeTemplates, renderExample, type PostfixTemplate } from './templates';
import { buildSnippet, suggestName } from './snippet';

const SELECT_CMD = 'kk.postfix.selectExpr';

/**
 * Completion provider for `expr.` (C# only). Each item's range is just `.partial` (Monaco requires a single-line range) and the
 * expression itself is removed with an additional text edit, so multi-line expressions work. The snippet contains the expression,
 * so Monaco re-indents it and tab stops (`$item$`, `$Type$`, …) work.
 */
export function registerPostfixProvider(monaco: typeof M): M.IDisposable {
  const cmd = monaco.editor.registerCommand(SELECT_CMD, (_a, start: number, end: number) => {
    const ed = EditorService.activeEditor;
    const model = ed?.getModel();
    if (!ed || !model) return;
    const s = model.getPositionAt(start);
    const e = model.getPositionAt(end);
    ed.setSelection(new monaco.Selection(s.lineNumber, s.column, e.lineNumber, e.column));
    ed.focus();
  });

  const provider = monaco.languages.registerCompletionItemProvider('csharp', {
    triggerCharacters: ['.'],
    provideCompletionItems(model, position) {
      if (getSetting<boolean>('postfix.enabled') === false) return undefined;
      if (getSetting<boolean>('postfix.disableInPowerSave') && useSettings.getState().values['system.powerSave'] === true) return undefined;
      const word = model.getWordUntilPosition(position);
      const dotCol = word.startColumn - 1;
      if (dotCol < 1 || model.getValueInRange(new monaco.Range(position.lineNumber, dotCol, position.lineNumber, dotCol + 1)) !== '.') return undefined;
      if (model.getValueLength() > getSetting<number>('postfix.maxFileKB') * 1024) return undefined;

      const text = model.getValue();
      const dotOffset = model.getOffsetAt({ lineNumber: position.lineNumber, column: dotCol });
      if (getSetting<boolean>('postfix.disableInCommentsAndStrings') && inNonCode(text, dotOffset)) return undefined;
      const scan = scanExpression(text, dotOffset);
      if (!scan || !scan.text.trim()) return undefined;

      const typeAware = getSetting<boolean>('postfix.typeAware') !== false;
      const info = inferKinds(scan.text, text, scan.start);
      const startPos = model.getPositionAt(scan.start);
      const baseIndent = /^[ \t]*/.exec(model.getLineContent(startPos.lineNumber))?.[0] ?? '';
      const range = new monaco.Range(position.lineNumber, dotCol, position.lineNumber, position.column);
      const removeExpr = { range: new monaco.Range(startPos.lineNumber, startPos.column, position.lineNumber, dotCol), text: '' };
      const names = { name: suggestName(scan.text) };
      const short = scan.text.length > 60 ? `${scan.text.slice(0, 57)}…` : scan.text.replace(/\s*\n\s*/g, ' ');

      const suggestions: M.languages.CompletionItem[] = [];
      for (const t of activeTemplates()) {
        const fit = typeAware ? appliesTo(t.applicableWhen, info) : 'yes';
        if (fit === 'no') continue;
        suggestions.push(item(monaco, t, fit, { range, removeExpr, scan, baseIndent, len: info.len, names, short, dotOffset }));
      }
      return { suggestions };
    },
  });
  return { dispose: () => { provider.dispose(); cmd.dispose(); } };
}

interface Ctx {
  range: M.Range;
  removeExpr: M.languages.TextEdit;
  scan: { start: number; text: string };
  baseIndent: string;
  len: 'Length' | 'Count' | null;
  names: Record<string, string>;
  short: string;
  dotOffset: number;
}

function item(monaco: typeof M, t: PostfixTemplate, fit: 'yes' | 'maybe', c: Ctx): M.languages.CompletionItem {
  const base: M.languages.CompletionItem = {
    label: { label: t.key, description: t.description },
    kind: monaco.languages.CompletionItemKind.Snippet,
    detail: `postfix · ${t.description}`,
    documentation: { value: `\`${c.short}.${t.key}\` →\n\`\`\`csharp\n${renderExample(t, c.short, c.len ?? 'Length')}\n\`\`\`${fit === 'maybe' ? '\n_Type of the expression is unknown — template may not apply._' : ''}` },
    filterText: `.${t.key}`,
    sortText: `~postfix${fit === 'yes' ? 'a' : 'b'}${t.key}`,
    range: c.range,
    insertText: '',
  };
  if (t.special === 'select') {
    return { ...base, command: { id: SELECT_CMD, title: 'Select expression', arguments: [c.scan.start, c.dotOffset] } };
  }
  return {
    ...base,
    insertText: buildSnippet({ template: t.template, expr: c.scan.text, baseIndent: c.baseIndent, len: c.len, names: c.names }),
    insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
    additionalTextEdits: [c.removeExpr],
  };
}
