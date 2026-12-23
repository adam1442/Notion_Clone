import type * as Monaco from 'monaco-editor';
import { SEMANTIC_LEGEND, SEMANTIC_TOKEN_TYPES, tagLanguage } from '@/features/editor/monaco/semanticLegend';
import type { Range } from './parser/types';
import type { SemType, SymbolKindName, XamlDiagnostic, XamlLanguageServiceLike } from './adapterTypes';
import type { XamlSettings } from './service/types';
import { XAML_WORD_PATTERN } from './highlight/monarch';
import { applyEdits, isTypingCandidate, planTyping, resolveCarets, typingNeedsParse, type Edit, type PlannedCaret, type TypingSettings } from './service/typing';
import { TagPairSync, touchesNameToken } from './tagSync';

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

export function installProviders(host: AdapterHost, lang: string = LANG): Monaco.IDisposable[] {
  const { monaco: m, service: svc } = host;
  const L = m.languages;
  const parse = (model: Model) => svc.parse(model.getValue(), model.getVersionId(), model.uri.toString());
  const K = L.CompletionItemKind;
  const kinds: Record<string, Monaco.languages.CompletionItemKind> = {
    class: K.Class, property: K.Property, event: K.Event, enumMember: K.EnumMember, keyword: K.Keyword, value: K.Value, snippet: K.Snippet, module: K.Module,
    color: K.Color, file: K.File, folder: K.Folder, variable: K.Variable, constant: K.Constant, function: K.Function, struct: K.Struct,
  };
  const out: Monaco.IDisposable[] = [];

  out.push(L.registerCompletionItemProvider(lang, {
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
            tags: e.deprecated ? [L.CompletionItemTag.Deprecated] : undefined,
            command: e.command ? { id: e.command.id, title: '', arguments: [e.command.args] } : e.retrigger ? { id: 'editor.action.triggerSuggest', title: '' } : undefined,
            additionalTextEdits: e.additionalEdits?.map((x) => ({ range: toRange(m, model, x.range), text: x.text })),
          };
        }),
      };
    },
  }));

  out.push(L.registerHoverProvider(lang, {
    provideHover(model, position) {
      if (!host.featuresOn(model)) return null;
      const h = svc.hover(parse(model), model.getOffsetAt(position));
      return h ? { range: toRange(m, model, h.range), contents: [{ value: h.markdown }] } : null;
    },
  }));

  out.push(L.registerDocumentSymbolProvider(lang, {
    displayName: 'XAML',
    provideDocumentSymbols(model) {
      if (!host.featuresOn(model)) return [];
      const conv = (s: ReturnType<typeof svc.symbols>[number]): Monaco.languages.DocumentSymbol => ({
        name: s.name, detail: s.detail, kind: symbolKind(m, s.kind), tags: [], range: toRange(m, model, s.range), selectionRange: toRange(m, model, s.selectionRange), children: s.children.map(conv),
      });
      return svc.symbols(parse(model)).map(conv);
    },
  }));

  out.push(L.registerFoldingRangeProvider(lang, {
    provideFoldingRanges(model) {
      if (!host.featuresOn(model)) return [];
      return svc.folding(parse(model)).map((f) => ({
        start: f.startLine + 1, end: f.endLine + 1,
        kind: f.kind === 'comment' ? L.FoldingRangeKind.Comment : f.kind === 'region' ? L.FoldingRangeKind.Region : undefined,
      }));
    },
  }));

  out.push(L.registerSelectionRangeProvider(lang, {
    provideSelectionRanges(model, positions) {
      if (!host.featuresOn(model)) return [];
      const doc = parse(model);
      return positions.map((p) => svc.selection(doc, model.getOffsetAt(p)).map((r) => ({ range: toRange(m, model, r) })));
    },
  }));

  out.push(L.registerLinkedEditingRangeProvider(lang, {
    provideLinkedEditingRanges(model, position) {
      if (!host.featuresOn(model)) return null;
      const r = svc.linkedEditing(parse(model), model.getOffsetAt(position));
      return r ? { ranges: r.map((x) => toRange(m, model, x)), wordPattern: XAML_WORD_PATTERN } : null;
    },
  }));

  out.push(L.registerDocumentSemanticTokensProvider(lang, {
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
      return { data: tagLanguage(data, model.getLanguageId()) };
    },
    releaseDocumentSemanticTokens() {},
  }));
  return out;
}

export function typingSettings(s: XamlSettings): TypingSettings {
  return {
    closeTag: s.autoCloseTags,
    completeEndTag: s.autoCloseTags && s.typingEndTagOnSlash,
    selfClose: s.typingSelfClose,
    equalsQuotes: s.typingEqualsQuotes,
    braceSuggest: s.typingBraceSuggest,
    alignAttributes: s.typingAlignAttributes,
  };
}

/**
 * Smart typing for one model: auto-close (`>`, `</`, `/`), `=""`, markup-extension suggest, align-attributes on Enter, and the
 * TagPairSync fallback for renaming tag pairs. Works from `model.onDidChangeContent` (there is no `onDidType` in Monaco 0.58) and
 * applies the result in a MICROTASK with `editor.executeEdits` on the editor that produced the change (found by comparing the
 * selections with the change, so there is no focus requirement: split panes, tests and IME work). `executeEdits` pushes no undo
 * stop, so the planned edit normally joins the keystroke's undo step (verified on the dev route `#/dev/xaml-typing`).
 * Undo/redo/flush and multi-character insertions (paste, completion items) are ignored. All decisions are made by the pure planners
 * in `service/typing.ts` and `tagSync.ts`.
 */
export function watchTyping(host: AdapterHost, model: Model): Monaco.IDisposable {
  const m = host.monaco;
  let snapshot = model.getValue(); // text AFTER the last change we saw (immutable strings: slices are cheap ropes)
  let snapshotVersion = model.getVersionId();
  let busy = false;
  const sync = new TagPairSync();

  const run = (ed: Monaco.editor.ICodeEditor, list: Edit[], target: { start: number; end: number; rtl: boolean }[], retrigger: boolean): void => {
    busy = true;
    try {
      const ops = list.map((x) => {
        const a = model.getPositionAt(x.start);
        const b = model.getPositionAt(x.end);
        return { range: new m.Range(a.lineNumber, a.column, b.lineNumber, b.column), text: x.text };
      });
      ed.executeEdits('xaml.typing', ops, () =>
        target.map((t) => {
          const a = model.getPositionAt(t.start);
          const b = model.getPositionAt(t.end);
          return t.rtl ? new m.Selection(b.lineNumber, b.column, a.lineNumber, a.column) : new m.Selection(a.lineNumber, a.column, b.lineNumber, b.column);
        }),
      );
    } finally {
      busy = false;
    }
    if (retrigger) ed.trigger('xaml.typing', 'editor.action.triggerSuggest', {});
  };

  return model.onDidChangeContent((e) => {
    if (e.isFlush) {
      snapshot = model.getValue();
      snapshotVersion = e.versionId;
      return;
    }
    const prev = snapshot;
    const prevVersion = snapshotVersion;
    snapshotVersion = e.versionId;
    let post = prev;
    for (const c of e.changes) post = post.slice(0, c.rangeOffset) + c.text + post.slice(c.rangeOffset + c.rangeLength); // changes arrive end→start
    if (post.length !== model.getValueLength()) post = model.getValue();
    snapshot = post;
    if (busy || e.isUndoing || e.isRedoing || !host.featuresOn(model)) return;
    const s = host.settings();
    const changes = e.changes;
    const nameEdit = s.tagPairSync && changes.every((c) => touchesNameToken(prev, { offset: c.rangeOffset, removed: c.rangeLength, text: c.text }));
    if (!nameEdit) sync.reset();
    if (!nameEdit && !changes.every((c) => isTypingCandidate(c.text))) return;
    const version = e.versionId;
    // changed spans in post-change coordinates, ascending
    let shift = 0;
    const spans = [...changes]
      .sort((a, b) => a.rangeOffset - b.rangeOffset)
      .map((c) => {
        const start = c.rangeOffset + shift;
        shift += c.text.length - c.rangeLength;
        return { start, end: start + c.text.length, text: c.text };
      });
    queueMicrotask(() => {
      if (busy || model.isDisposed() || model.getVersionId() !== version) return;
      const editors = m.editor.getEditors().filter((x) => x.getModel() === model);
      const offsetOf = (sel: Monaco.Selection, end: boolean): number => model.getOffsetAt(end ? sel.getEndPosition() : sel.getStartPosition());
      if (nameEdit) {
        const out = sync.plan(prev, (t) => host.service.parse(t, prevVersion, model.uri.toString()), changes.map((c) => ({ offset: c.rangeOffset, removed: c.rangeLength, text: c.text })));
        if (!out) return;
        const ed = editors.find((x) => (x.getSelections() ?? []).some((sel) => spans.some((sp) => offsetOf(sel, true) >= sp.start && offsetOf(sel, true) <= sp.end)));
        if (!ed) return;
        const map = applyEdits(post, out).map;
        run(ed, out, (ed.getSelections() ?? []).map((sel) => ({ start: map(offsetOf(sel, false)), end: map(offsetOf(sel, true)), rtl: sel.getDirection() === m.SelectionDirection.RTL })), false);
        return;
      }
      const ts = typingSettings(s);
      const planned: PlannedCaret[] = spans.map((sp) => ({ at: sp.text === '{}' ? sp.start + 1 : sp.end, plan: null }));
      if (!spans.some((sp, i) => typingNeedsParse(post, { offset: planned[i].at, text: sp.text }))) return;
      const doc = host.service.parse(post, version, model.uri.toString());
      spans.forEach((sp, i) => (planned[i].plan = planTyping(doc, { offset: planned[i].at, text: sp.text }, ts)));
      if (!planned.some((p) => p.plan)) return;
      const res = resolveCarets(planned);
      if (!res) return;
      const ed = editors.find((x) => {
        const sl = x.getSelections() ?? [];
        return sl.length === planned.length && sl.every((sel) => sel.isEmpty() && planned.some((p) => p.at === offsetOf(sel, false)));
      });
      if (!ed) return;
      const target = (ed.getSelections() ?? []).map((sel) => {
        const i = planned.findIndex((p) => p.at === offsetOf(sel, false));
        return { start: res.carets[i], end: res.carets[i], rtl: false };
      });
      run(ed, res.edits, target, planned.some((p) => p.plan?.retrigger));
    });
  });
}

/**
 * Turns Monaco's native linked editing on for XAML models only (the option is editor-wide and off by default, which is why tag
 * renaming never worked). Other languages keep the default (off), so their LSP providers are unaffected.
 */
export function installLinkedEditingOption(host: AdapterHost, isXaml: (model: Model) => boolean = (x) => x.getLanguageId() === LANG): { reapply(): void; dispose(): void } {
  const m = host.monaco;
  const hooked = new WeakSet<object>();
  const subs: Monaco.IDisposable[] = [];
  const apply = (ed: Monaco.editor.ICodeEditor): void => {
    const model = ed.getModel();
    const on = !!model && isXaml(model) && host.settings().linkedEditing && host.featuresOn(model);
    if (ed.getOption(m.editor.EditorOption.linkedEditing) !== on) ed.updateOptions({ linkedEditing: on });
  };
  const hook = (ed: Monaco.editor.ICodeEditor): void => {
    if (hooked.has(ed)) return;
    hooked.add(ed);
    apply(ed);
    subs.push(ed.onDidChangeModel(() => apply(ed)));
  };
  m.editor.getEditors().forEach(hook);
  subs.push(m.editor.onDidCreateEditor(hook));
  return { reapply: () => m.editor.getEditors().forEach(apply), dispose: () => subs.forEach((x) => x.dispose()) };
}
