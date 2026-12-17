import type * as Monaco from 'monaco-editor';
import { SEMANTIC_LEGEND, SEMANTIC_TOKEN_TYPES } from '@/features/editor/monaco/semanticLegend';
import type { Range } from './parser/types';
import type { SemType, SymbolKindName, XamlDiagnostic, XamlLanguageServiceLike } from './adapterTypes';
import type { XamlSettings } from './service/types';

type M = typeof Monaco;
type Model = Monaco.editor.ITextModel;

/** What the adapter needs from the surrounding app (kept narrow so the core stays Monaco-free). */
export interface AdapterHost {
  monaco: M;
  service: XamlLanguageServiceLike;
  settings(): XamlSettings;
  powerSave(): boolean;
  /** False when the model only gets highlighting (disabled, too big, large-file mode). */
  featuresOn(model: Model): boolean;
  filesFor(model: Model, exts: string[]): string[];
}

const LANG = 'xaml';
const SEM_INDEX = new Map<string, number>(SEMANTIC_TOKEN_TYPES.map((t, i) => [t, i]));

export const toRange = (m: M, model: Model, r: Range): Monaco.Range => {
  const a = model.getPositionAt(r.start);
  const b = model.getPositionAt(r.end);
  return new m.Range(a.lineNumber, a.column, b.lineNumber, b.column);
};

export function toMarker(m: M, model: Model, d: XamlDiagnostic): Monaco.editor.IMarkerData {
  const r = toRange(m, model, d.range);
  const S = m.MarkerSeverity;
  return {
    severity: d.severity === 'error' ? S.Error : d.severity === 'warning' ? S.Warning : d.severity === 'info' ? S.Info : S.Hint,
    message: d.message, code: d.code, source: 'xaml', tags: d.unnecessary ? [m.MarkerTag.Unnecessary] : undefined,
    startLineNumber: r.startLineNumber, startColumn: r.startColumn, endLineNumber: r.endLineNumber, endColumn: r.endColumn,
  };
}

function symbolKind(m: M, k: SymbolKindName): Monaco.languages.SymbolKind {
  const S = m.languages.SymbolKind;
  switch (k) {
    case 'class': return S.Class;
    case 'struct': return S.Struct;
    case 'function': return S.Function;
    case 'key': return S.Key;
    case 'variable': return S.Variable;
    case 'property': return S.Property;
    case 'field': return S.Field;
    case 'event': return S.Event;
    case 'namespace': return S.Namespace;
    default: return S.Object;
  }
}

export function installProviders(host: AdapterHost): Monaco.IDisposable[] {
  const { monaco: m, service: svc } = host;
  const L = m.languages;
  const parse = (model: Model) => svc.parse(model.getValue(), model.getVersionId(), model.uri.toString());
  const K = L.CompletionItemKind;
  const kinds: Record<string, Monaco.languages.CompletionItemKind> = {
    class: K.Class, property: K.Property, event: K.Event, enumMember: K.EnumMember, keyword: K.Keyword, value: K.Value, snippet: K.Snippet, module: K.Module,
    color: K.Color, file: K.File, folder: K.Folder, variable: K.Variable, constant: K.Constant, function: K.Function, struct: K.Struct,
  };
  const out: Monaco.IDisposable[] = [];

  out.push(L.registerCompletionItemProvider(LANG, {
    triggerCharacters: ['<', ' ', ':', '.', '{', '=', '"', "'", '/', ',', '\n'],
    provideCompletionItems(model, position, _ctx, token) {
      if (!host.featuresOn(model)) return { suggestions: [] };
      const doc = parse(model);
      const caret = model.getOffsetAt(position);
      const entries = svc.complete(doc, caret, { files: (exts) => host.filesFor(model, exts) });
      if (token.isCancellationRequested) return { suggestions: [] };
      const word = model.getWordUntilPosition(position);
      const fallback = new m.Range(position.lineNumber, word.startColumn, position.lineNumber, word.endColumn);
      return {
        suggestions: entries.map<Monaco.languages.CompletionItem>((e) => {
          const start = model.getPositionAt(e.range.start);
          const end = model.getPositionAt(Math.max(e.range.end, caret));
          const ok = start.lineNumber === position.lineNumber && end.lineNumber === position.lineNumber && start.column <= position.column;
          const range = ok
            ? { insert: new m.Range(start.lineNumber, start.column, position.lineNumber, position.column), replace: new m.Range(start.lineNumber, start.column, end.lineNumber, end.column) }
            : fallback;
          return {
            label: e.label, kind: kinds[e.kind] ?? K.Text, insertText: e.insertText, range, detail: e.detail, sortText: e.sortText, filterText: e.filterText, preselect: e.preselect,
            insertTextRules: e.isSnippet ? L.CompletionItemInsertTextRule.InsertAsSnippet : undefined,
            documentation: e.documentation ? { value: e.documentation } : undefined,
            commitCharacters: e.commitCharacters,
            command: e.command ? { id: e.command.id, title: '', arguments: [e.command.args] } : e.retrigger ? { id: 'editor.action.triggerSuggest', title: '' } : undefined,
            additionalTextEdits: e.additionalEdits?.map((x) => ({ range: toRange(m, model, x.range), text: x.text })),
          };
        }),
      };
    },
  }));

  out.push(L.registerHoverProvider(LANG, {
    provideHover(model, position) {
      if (!host.featuresOn(model)) return null;
      const h = svc.hover(parse(model), model.getOffsetAt(position));
      return h ? { range: toRange(m, model, h.range), contents: [{ value: h.markdown }] } : null;
    },
  }));

  out.push(L.registerDocumentSymbolProvider(LANG, {
    displayName: 'XAML',
    provideDocumentSymbols(model) {
      if (!host.featuresOn(model)) return [];
      const conv = (s: ReturnType<typeof svc.symbols>[number]): Monaco.languages.DocumentSymbol => ({
        name: s.name, detail: s.detail, kind: symbolKind(m, s.kind), tags: [], range: toRange(m, model, s.range), selectionRange: toRange(m, model, s.selectionRange), children: s.children.map(conv),
      });
      return svc.symbols(parse(model)).map(conv);
    },
  }));

  out.push(L.registerFoldingRangeProvider(LANG, {
    provideFoldingRanges(model) {
      if (!host.featuresOn(model)) return [];
      return svc.folding(parse(model)).map((f) => ({
        start: f.startLine + 1, end: f.endLine + 1,
        kind: f.kind === 'comment' ? L.FoldingRangeKind.Comment : f.kind === 'region' ? L.FoldingRangeKind.Region : undefined,
      }));
    },
  }));

  out.push(L.registerSelectionRangeProvider(LANG, {
    provideSelectionRanges(model, positions) {
      if (!host.featuresOn(model)) return [];
      const doc = parse(model);
      return positions.map((p) => svc.selection(doc, model.getOffsetAt(p)).map((r) => ({ range: toRange(m, model, r) })));
    },
  }));

  out.push(L.registerLinkedEditingRangeProvider(LANG, {
    provideLinkedEditingRanges(model, position) {
      if (!host.featuresOn(model)) return null;
      const r = svc.linkedEditing(parse(model), model.getOffsetAt(position));
      return r ? { ranges: r.map((x) => toRange(m, model, x)), wordPattern: /[\w.:\-]+/ } : null;
    },
  }));

  out.push(L.registerDocumentSemanticTokensProvider(LANG, {
    getLegend: () => SEMANTIC_LEGEND,
    provideDocumentSemanticTokens(model) {
      const s = host.settings();
      if (!s.semanticHighlighting || host.powerSave() || !host.featuresOn(model)) return null;
      const toks = svc.semanticTokens(parse(model));
      const data = new Uint32Array(toks.length * 5);
      let pl = 0;
      let pc = 0;
      toks.forEach((t, i) => {
        data[i * 5] = t.line - pl;
        data[i * 5 + 1] = t.line === pl ? t.start - pc : t.start;
        data[i * 5 + 2] = t.length;
        data[i * 5 + 3] = SEM_INDEX.get(t.type as SemType) ?? 0;
        data[i * 5 + 4] = t.modifiers;
        pl = t.line;
        pc = t.start;
      });
      return { data };
    },
    releaseDocumentSemanticTokens() {},
  }));
  return out;
}

/** Applies the single-character auto-close edit after typing `>` or `/` (see service.autoClose). */
export function watchAutoClose(host: AdapterHost, model: Model): Monaco.IDisposable {
  const m = host.monaco;
  return model.onDidChangeContent((e) => {
    if (e.isUndoing || e.isRedoing || e.isFlush || e.changes.length !== 1) return;
    const c = e.changes[0];
    if (c.text !== '>' && c.text !== '/') return;
    if (!host.settings().autoCloseTags || !host.featuresOn(model)) return;
    const typed = c.text as '>' | '/';
    const after = c.rangeOffset + 1;
    setTimeout(() => {
      if (model.isDisposed()) return;
      const ed = m.editor.getEditors().find((x) => x.getModel() === model && x.hasTextFocus());
      const sel = ed?.getSelection();
      if (!ed || !sel || !sel.isEmpty() || model.getOffsetAt(sel.getStartPosition()) !== after) return;
      const edit = host.service.autoClose(host.service.parse(model.getValue(), model.getVersionId(), model.uri.toString()), after, typed);
      if (!edit) return;
      const p = model.getPositionAt(edit.at);
      const col = p.column + (edit.caret - edit.at); // post-edit caret column (the inserted text is single-line)
      ed.executeEdits('xaml.autoclose', [{ range: new m.Range(p.lineNumber, p.column, p.lineNumber, p.column), text: edit.text, forceMoveMarkers: edit.caret !== edit.at }], [
        new m.Selection(p.lineNumber, col, p.lineNumber, col),
      ]);
    }, 0);
  });
}
