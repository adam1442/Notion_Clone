import { callFinisher } from '@/features/editor/intelligence/pluginFinish';
import type * as Monaco from 'monaco-editor';
import { onMonacoLoaded } from '@/features/editor/monaco/loader';
import { createLogger } from '@/core/log';
import type * as Api from '../api/types';
import type { DiagnosticCollection, Disposable, ProviderKind } from '../api/types';
import type { ProviderImpl, ProviderOptions } from '../host/env';
import type { ContributedLanguage } from '../packaging/manifestTypes';
import {
  completionKind, fromMonacoColor, fromMonacoPosition, fromMonacoRange, markerSeverity, toDocumentDto, toDocumentSymbol,
  toLanguageConfiguration, toMonacoColor, toMonacoEdit, toMonacoRange,
} from './monacoConvert';
import { remapSemanticTokens } from '../semantic';
import { SEMANTIC_TOKEN_MODIFIERS, SEMANTIC_TOKEN_TYPES } from '@/features/editor/monaco/semanticLegend';
import { ExtraTokenTypes } from '../semantic';

/**
 * Registers plugin contributions in Monaco — lazily and without ever forcing Monaco to load: every operation runs
 * when `loader.ts` reports that Monaco is ready (immediately if it already is).
 *
 * MONACO LIMITATION (documented in docs/plugins/ARCHITECTURE.md): a language id can never be unregistered. When a
 * plugin goes away we dispose the tokenizer, configuration and providers; the id stays known to Monaco, and open
 * models are switched back to `plaintext` by `redetectOpenLanguages()`.
 */
type M = typeof Monaco;
const log = createLogger('plugins.monaco');

/** Runs `fn` once Monaco exists; the returned disposable cancels it or disposes what `fn` returned. */
export function whenMonaco(fn: (m: M) => Monaco.IDisposable | void): Disposable {
  let inner: Monaco.IDisposable | void;
  let disposed = false;
  const sub = onMonacoLoaded((m) => {
    if (disposed) return;
    try {
      inner = fn(m);
    } catch (e) {
      log.error(`monaco registration failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  });
  return {
    dispose() {
      disposed = true;
      sub.dispose();
      inner?.dispose();
    },
  };
}

export function ensureLanguageRegistered(lang: ContributedLanguage): Disposable {
  return whenMonaco((m) => {
    if (!m.languages.getLanguages().some((l) => l.id === lang.id)) m.languages.register({ id: lang.id, aliases: lang.aliases ?? [lang.label ?? lang.id] });
  });
}

export function setGrammar(languageId: string, grammar: unknown): Disposable {
  return whenMonaco((m) => m.languages.setMonarchTokensProvider(languageId, structuredClone(grammar) as Monaco.languages.IMonarchLanguage));
}

export function setLanguageConfiguration(languageId: string, json: unknown): Disposable {
  return whenMonaco((m) => m.languages.setLanguageConfiguration(languageId, toLanguageConfiguration(json as Record<string, unknown>)));
}

interface SnippetJson {
  prefix: string | string[];
  body: string | string[];
  description?: string;
}

export function addSnippets(languageId: string, snippets: unknown): Disposable {
  return whenMonaco((m) => {
    const entries = Object.entries(snippets as Record<string, SnippetJson>);
    return m.languages.registerCompletionItemProvider(languageId, {
      provideCompletionItems(model, position) {
        const word = model.getWordUntilPosition(position);
        const range = { startLineNumber: position.lineNumber, endLineNumber: position.lineNumber, startColumn: word.startColumn, endColumn: word.endColumn };
        const suggestions: Monaco.languages.CompletionItem[] = [];
        for (const [name, s] of entries) {
          for (const prefix of Array.isArray(s.prefix) ? s.prefix : [s.prefix]) {
            suggestions.push({
              label: prefix,
              detail: name,
              documentation: s.description,
              kind: m.languages.CompletionItemKind.Snippet,
              insertText: Array.isArray(s.body) ? s.body.join('\n') : s.body,
              insertTextRules: m.languages.CompletionItemInsertTextRule.InsertAsSnippet,
              range,
            });
          }
        }
        return { suggestions };
      },
    });
  });
}

/* ----------------------------------------------------------------------------------------------- providers */

/** Provider results are untrusted data from a plugin: a malformed one must not break the editor. */
async function safely<T>(kind: string, job: () => Promise<T | null | undefined> | T | null | undefined): Promise<T | undefined> {
  try {
    return (await job()) ?? undefined;
  } catch (e) {
    log.warn(`${kind} provider threw: ${e instanceof Error ? e.message : String(e)}`);
    return undefined;
  }
}

type Fn = (...args: unknown[]) => Promise<unknown> | unknown;
const call = (impl: ProviderImpl, name: string): Fn => (impl[name] as Fn).bind(impl);

const extraTypes = new ExtraTokenTypes(SEMANTIC_TOKEN_TYPES);

export function extendLegend(types: string[]): Disposable {
  for (const t of types) extraTypes.add(t);
  return { dispose() {} }; // append-only by design: indices must stay stable for the whole session
}

function register(m: M, kind: ProviderKind, selector: string | readonly string[], impl: ProviderImpl, options: ProviderOptions): Monaco.IDisposable {
  const sel = typeof selector === 'string' ? selector : Array.from(selector);
  const L = m.languages;
  switch (kind) {
    case 'completion':
      return L.registerCompletionItemProvider(sel, {
        triggerCharacters: options.triggerCharacters,
        async provideCompletionItems(model, position, _ctx, token) {
          const word = model.getWordUntilPosition(position);
          const fallback = { startLineNumber: position.lineNumber, endLineNumber: position.lineNumber, startColumn: word.startColumn, endColumn: word.endColumn };
          const items = await safely<Api.CompletionItem[]>(kind, () => call(impl, 'provideCompletionItems')(toDocumentDto(model), fromMonacoPosition(position), token) as Promise<Api.CompletionItem[]>);
          const finish = callFinisher(model, position, { startLineNumber: fallback.startLineNumber, startColumn: fallback.startColumn });
          return {
            suggestions: (items ?? []).slice(0, 2000).map((i) => finish(i, {
              label: i.label,
              kind: completionKind(m, i.kind),
              detail: i.detail,
              documentation: i.documentation ? { value: i.documentation } : undefined,
              insertText: i.insertText ?? i.label,
              insertTextRules: i.insertTextFormat === 'snippet' ? L.CompletionItemInsertTextRule.InsertAsSnippet : undefined,
              sortText: i.sortText,
              filterText: i.filterText,
              commitCharacters: i.commitCharacters,
              range: i.range ? toMonacoRange(i.range) : fallback,
            })),
          };
        },
      });
    case 'hover':
      return L.registerHoverProvider(sel, {
        async provideHover(model, position, token) {
          const h = await safely<Api.Hover>(kind, () => call(impl, 'provideHover')(toDocumentDto(model), fromMonacoPosition(position), token) as Promise<Api.Hover>);
          return h ? { contents: h.contents.map((value) => ({ value })), range: h.range ? toMonacoRange(h.range) : undefined } : null;
        },
      });
    case 'signatureHelp':
      return L.registerSignatureHelpProvider(sel, {
        signatureHelpTriggerCharacters: options.triggerCharacters,
        async provideSignatureHelp(model, position, token) {
          const s = await safely<Api.SignatureHelp>(kind, () => call(impl, 'provideSignatureHelp')(toDocumentDto(model), fromMonacoPosition(position), token) as Promise<Api.SignatureHelp>);
          if (!s) return null;
          return {
            value: {
              signatures: s.signatures.map((x) => ({
                label: x.label,
                documentation: x.documentation ? { value: x.documentation } : undefined,
                parameters: x.parameters.map((p) => ({ label: p.label, documentation: p.documentation ? { value: p.documentation } : undefined })),
              })),
              activeSignature: s.activeSignature,
              activeParameter: s.activeParameter,
            },
            dispose() {},
          };
        },
      });
    case 'definition':
      return L.registerDefinitionProvider(sel, {
        async provideDefinition(model, position, token) {
          const r = await safely<Api.Location[]>(kind, () => call(impl, 'provideDefinition')(toDocumentDto(model), fromMonacoPosition(position), token) as Promise<Api.Location[]>);
          return (r ?? []).map((l) => ({ uri: m.Uri.parse(l.uri), range: toMonacoRange(l.range) }));
        },
      });
    case 'references':
      return L.registerReferenceProvider(sel, {
        async provideReferences(model, position, context, token) {
          const r = await safely<Api.Location[]>(kind, () => call(impl, 'provideReferences')(toDocumentDto(model), fromMonacoPosition(position), context.includeDeclaration, token) as Promise<Api.Location[]>);
          return (r ?? []).map((l) => ({ uri: m.Uri.parse(l.uri), range: toMonacoRange(l.range) }));
        },
      });
    case 'rename':
      return L.registerRenameProvider(sel, {
        async provideRenameEdits(model, position, newName, token) {
          const edits = await safely<Api.TextEdit[]>(kind, () => call(impl, 'provideRenameEdits')(toDocumentDto(model), fromMonacoPosition(position), newName, token) as Promise<Api.TextEdit[]>);
          return { edits: (edits ?? []).map((e) => ({ resource: model.uri, versionId: undefined, textEdit: toMonacoEdit(e) })) };
        },
      });
    case 'documentSymbols':
      return L.registerDocumentSymbolProvider(sel, {
        async provideDocumentSymbols(model, token) {
          const r = await safely<Api.DocumentSymbol[]>(kind, () => call(impl, 'provideDocumentSymbols')(toDocumentDto(model), token) as Promise<Api.DocumentSymbol[]>);
          return (r ?? []).map((s) => toDocumentSymbol(m, s));
        },
      });
    case 'foldingRanges':
      return L.registerFoldingRangeProvider(sel, {
        async provideFoldingRanges(model, _ctx, token) {
          const r = await safely<Api.FoldingRange[]>(kind, () => call(impl, 'provideFoldingRanges')(toDocumentDto(model), token) as Promise<Api.FoldingRange[]>);
          const kinds = { comment: L.FoldingRangeKind.Comment, imports: L.FoldingRangeKind.Imports, region: L.FoldingRangeKind.Region };
          return (r ?? []).map((f) => ({ start: f.startLine, end: f.endLine, kind: f.kind ? kinds[f.kind] : undefined }));
        },
      });
    case 'selectionRanges':
      return L.registerSelectionRangeProvider(sel, {
        async provideSelectionRanges(model, positions, token) {
          const r = await safely<Api.SelectionRange[]>(kind, () => call(impl, 'provideSelectionRanges')(toDocumentDto(model), positions.map(fromMonacoPosition), token) as Promise<Api.SelectionRange[]>);
          const chain = (s: Api.SelectionRange): Monaco.languages.SelectionRange[] => {
            const out: Monaco.languages.SelectionRange[] = [];
            for (let cur: Api.SelectionRange | undefined = s; cur; cur = cur.parent) out.push({ range: toMonacoRange(cur.range) });
            return out;
          };
          return (r ?? []).map(chain);
        },
      });
    case 'semanticTokens': {
      const legend = options.legend ?? (impl.legend as Api.SemanticTokensLegend);
      const target = { types: extraTypes.all(), modifiers: SEMANTIC_TOKEN_MODIFIERS as readonly string[] };
      return L.registerDocumentSemanticTokensProvider(sel, {
        getLegend: () => ({ tokenTypes: target.types, tokenModifiers: [...target.modifiers] }),
        async provideDocumentSemanticTokens(model, _last, token) {
          const r = await safely<Api.SemanticTokens>(kind, () => call(impl, 'provideDocumentSemanticTokens')(toDocumentDto(model), token) as Promise<Api.SemanticTokens>);
          if (!r) return null;
          return { data: Uint32Array.from(remapSemanticTokens(r.data, legend, target, model.getLanguageId())) };
        },
        releaseDocumentSemanticTokens() {},
      });
    }
    case 'codeActions':
      return L.registerCodeActionProvider(sel, {
        async provideCodeActions(model, range, _ctx, token) {
          const r = await safely<Api.CodeAction[]>(kind, () => call(impl, 'provideCodeActions')(toDocumentDto(model), fromMonacoRange(range), token) as Promise<Api.CodeAction[]>);
          return {
            actions: (r ?? []).map((a) => ({ title: a.title, kind: a.kind, isPreferred: a.isPreferred, edit: { edits: a.edits.map((e) => ({ resource: model.uri, versionId: undefined, textEdit: toMonacoEdit(e) })) } })),
            dispose() {},
          };
        },
      });
    case 'formatting':
      return L.registerDocumentFormattingEditProvider(sel, {
        async provideDocumentFormattingEdits(model, opts, token) {
          const r = await safely<Api.TextEdit[]>(kind, () => call(impl, 'provideDocumentFormattingEdits')(toDocumentDto(model), { tabSize: opts.tabSize, insertSpaces: opts.insertSpaces }, token) as Promise<Api.TextEdit[]>);
          return (r ?? []).map(toMonacoEdit);
        },
      });
    case 'inlayHints':
      return L.registerInlayHintsProvider(sel, {
        async provideInlayHints(model, range, token) {
          const r = await safely<Api.InlayHint[]>(kind, () => call(impl, 'provideInlayHints')(toDocumentDto(model), fromMonacoRange(range), token) as Promise<Api.InlayHint[]>);
          return {
            hints: (r ?? []).map((h) => ({
              label: h.label,
              position: { lineNumber: h.position.line, column: h.position.column },
              kind: h.kind === 'parameter' ? L.InlayHintKind.Parameter : h.kind === 'type' ? L.InlayHintKind.Type : undefined,
              paddingLeft: h.paddingLeft,
              paddingRight: h.paddingRight,
            })),
            dispose() {},
          };
        },
      });
    case 'colors':
      return L.registerColorProvider(sel, {
        async provideDocumentColors(model, token) {
          const r = await safely<Api.ColorInformation[]>(kind, () => call(impl, 'provideDocumentColors')(toDocumentDto(model), token) as Promise<Api.ColorInformation[]>);
          return (r ?? []).map((c) => ({ range: toMonacoRange(c.range), color: toMonacoColor(c.color) }));
        },
        async provideColorPresentations(_model, info, token) {
          const r = await safely<Api.ColorPresentation[]>(kind, () => call(impl, 'provideColorPresentations')(fromMonacoColor(info.color), fromMonacoRange(info.range), token) as Promise<Api.ColorPresentation[]>);
          return (r ?? []).map((p) => ({ label: p.label }));
        },
      });
    case 'documentHighlights':
      return L.registerDocumentHighlightProvider(sel, {
        async provideDocumentHighlights(model, position, token) {
          const r = await safely<Api.DocumentHighlight[]>(kind, () => call(impl, 'provideDocumentHighlights')(toDocumentDto(model), fromMonacoPosition(position), token) as Promise<Api.DocumentHighlight[]>);
          const kinds = { text: L.DocumentHighlightKind.Text, read: L.DocumentHighlightKind.Read, write: L.DocumentHighlightKind.Write };
          return (r ?? []).map((h) => ({ range: toMonacoRange(h.range), kind: h.kind ? kinds[h.kind] : undefined }));
        },
      });
  }
}

export function registerProvider(kind: ProviderKind, selector: string | readonly string[], impl: ProviderImpl, options: ProviderOptions): Disposable {
  return whenMonaco((m) => register(m, kind, selector, impl, options));
}

/* ---------------------------------------------------------------------------------------------- diagnostics */

export function createDiagnosticCollection(name: string): DiagnosticCollection {
  const owner = `plugin:${name}`;
  const byUri = new Map<string, readonly Api.Diagnostic[]>();
  let monaco: M | null = null;
  const apply = (m: M, uri: string): void => {
    const model = m.editor.getModel(m.Uri.parse(uri));
    if (!model) return;
    const list = byUri.get(uri) ?? [];
    m.editor.setModelMarkers(model, owner, list.slice(0, 5000).map((d) => ({
      ...toMonacoRange(d.range),
      message: d.message,
      severity: markerSeverity(m, d.severity),
      code: d.code === undefined ? undefined : String(d.code),
      source: d.source,
    })));
  };
  const sub = whenMonaco((m) => {
    monaco = m;
    for (const uri of byUri.keys()) apply(m, uri);
    // Models created after the diagnostics were published get their markers when they appear.
    return m.editor.onDidCreateModel((model) => apply(m, model.uri.toString()));
  });
  return {
    name,
    set(uri, diagnostics) {
      byUri.set(uri, diagnostics);
      if (monaco) apply(monaco, uri);
    },
    delete(uri) {
      byUri.delete(uri);
      if (monaco) apply(monaco, uri);
    },
    clear() {
      const uris = Array.from(byUri.keys());
      byUri.clear();
      if (monaco) for (const u of uris) apply(monaco, u);
    },
    dispose() {
      const uris = Array.from(byUri.keys());
      byUri.clear();
      if (monaco) for (const u of uris) apply(monaco, u);
      sub.dispose();
    },
  };
}
