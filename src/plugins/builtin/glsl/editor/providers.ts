// Monaco providers. Each one asks the worker and adapts the (already Monaco-shaped) answer; `null` means
// "nothing yet" and never blocks the editor.
import type * as Monaco from 'monaco-editor';
import { contextAt } from '@/features/editor/intelligence/csScan';
import { intel } from '@/features/editor/intelligence/settings';
import { SEMANTIC_LEGEND } from '@/features/editor/monaco/semanticLegend';
import { GLSL } from './controller';
import type { GlslController } from './controller';
import { INLAY_KINDS } from './settingsKeys';
import type { EditDto, FileEditDto, IRange, LocationDto } from './protocol';

type M = typeof Monaco;

interface SymbolDto {
  name: string;
  kind: string;
  detail: string;
  entry: boolean;
  range: IRange;
  selectionRange: IRange;
  children: SymbolDto[];
}

interface CompletionDto {
  range: IRange;
  items: { label: string; kind: string; detail?: string; documentation?: string; insertText: string; isSnippet: boolean; sortText: string; deprecated: boolean }[];
}

const COMPLETION_KINDS: Record<string, keyof typeof Monaco.languages.CompletionItemKind> = {
  variable: 'Variable', parameter: 'Variable', constant: 'Constant', function: 'Function', field: 'Field', struct: 'Struct', type: 'Class',
  keyword: 'Keyword', macro: 'Constant', snippet: 'Snippet', swizzle: 'Property', layout: 'Property', directive: 'Keyword', extension: 'Module', file: 'File', value: 'Value',
};

const SYMBOL_KINDS: Record<string, keyof typeof Monaco.languages.SymbolKind> = {
  function: 'Function', struct: 'Struct', field: 'Field', block: 'Interface', uniform: 'Property', input: 'Variable', output: 'Variable', variable: 'Variable', constant: 'Constant', macro: 'Constant',
};

const before = (line: number, column: number, otherLine: number, otherColumn: number): boolean => line < otherLine || (line === otherLine && column <= otherColumn);
/** Two edits conflict unless one ends before the other starts. */
export const overlaps = (a: IRange, b: IRange): boolean => !before(a.endLineNumber, a.endColumn, b.startLineNumber, b.startColumn) && !before(b.endLineNumber, b.endColumn, a.startLineNumber, a.startColumn);

/** Typing a space should only open completion where a value or name is expected. */
export function completesAfterSpace(before: string): boolean {
  return /(?:[=,(:?]|^\s*#\s*\w+)\s$/.test(before);
}

/** `void` calls that form a whole statement get their `;` (only inside code blocks, at the end of the line). */
export function terminateVoidCalls(items: Monaco.languages.CompletionItem[], text: string, wordStart: number, after: string): void {
  if (!intel().autoSemicolon || !/^\s*(?:\}\s*)?$/.test(after) || text.length > 1_500_000) return;
  const ctx = contextAt(text, wordStart);
  if (!ctx.inCode || ctx.scope !== 'block' || ctx.prefix.trim() !== '') return;
  for (const item of items) {
    if (item.command && item.detail?.startsWith('void ')) item.insertText = item.insertText.replace(/\)(\$0)?$/, ');$0');
  }
}

export function toCompletionList(monaco: M, dto: CompletionDto): Monaco.languages.CompletionList {
  return {
    suggestions: dto.items.map((i) => ({
      label: i.label,
      kind: monaco.languages.CompletionItemKind[COMPLETION_KINDS[i.kind] ?? 'Text'],
      detail: i.detail,
      documentation: i.documentation ? { value: i.documentation } : undefined,
      insertText: i.insertText,
      insertTextRules: i.isSnippet ? monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet : undefined,
      sortText: i.sortText,
      tags: i.deprecated ? [monaco.languages.CompletionItemTag.Deprecated] : undefined,
      range: dto.range,
      command: i.kind === 'function' && i.isSnippet ? { id: 'editor.action.triggerParameterHints', title: 'Parameter hints' } : undefined,
    })),
  };
}

export function toDocumentSymbols(monaco: M, symbols: SymbolDto[]): Monaco.languages.DocumentSymbol[] {
  return symbols.map((s) => ({
    name: s.name,
    detail: s.entry ? `${s.detail} · entry point` : s.detail,
    kind: monaco.languages.SymbolKind[SYMBOL_KINDS[s.kind] ?? 'Variable'],
    tags: [],
    range: s.range,
    selectionRange: s.selectionRange,
    children: toDocumentSymbols(monaco, s.children),
  }));
}

export function registerProviders(controller: GlslController): Monaco.IDisposable[] {
  const { host } = controller;
  const { monaco } = host;
  const L = monaco.languages;
  const ask = <T>(method: string, model: Monaco.editor.ITextModel, params: unknown, token?: Monaco.CancellationToken) => controller.request<T>(method, model, params, token);
  /** Files a navigation result pointed at; only those are opened by our editor opener. */
  const targets = new Set<string>();
  const toLocation = (model: Monaco.editor.ITextModel, l: LocationDto): Monaco.languages.Location => {
    if (l.path === host.pathOf(model)) return { uri: model.uri, range: l.range };
    const uri = host.uriOf(l.path);
    targets.add(uri.toString());
    return { uri, range: l.range };
  };
  const textEdits = (edits: EditDto[] | null): Monaco.languages.TextEdit[] => edits ?? [];
  const workspaceEdit = (model: Monaco.editor.ITextModel, edits: EditDto[]): Monaco.languages.WorkspaceEdit => ({
    edits: edits.map((e) => ({ resource: model.uri, versionId: model.getVersionId(), textEdit: { range: e.range, text: e.text } })),
  });

  const refresh = new monaco.Emitter<void>();
  const formatOptions = (model: Monaco.editor.ITextModel, o: Monaco.languages.FormattingOptions) => ({
    indentSize: o.tabSize,
    useTabs: !o.insertSpaces,
    insertFinalNewline: host.finalNewline(host.pathOf(model)),
    ...host.formatPreferences(),
  });
  const navigation = (method: string) => async (model: Monaco.editor.ITextModel, position: Monaco.Position, token: Monaco.CancellationToken) => {
    const l = await ask<LocationDto>(method, model, { position }, token);
    return l ? toLocation(model, l) : null;
  };

  return [
    refresh,
    controller.onDidAnalyse(() => refresh.fire()),
    L.registerCompletionItemProvider(GLSL, {
      triggerCharacters: ['.', '#', '(', ',', ' ', ':', '=', '"'],
      async provideCompletionItems(model, position, context, token) {
        const before = model.getLineContent(position.lineNumber).slice(0, position.column - 1);
        if (context.triggerCharacter === ' ' && !completesAfterSpace(before)) return { suggestions: [] };
        if (context.triggerCharacter === '"' && !/^\s*#\s*include\s*"$/.test(before)) return { suggestions: [] };
        let includeFiles: string[] | undefined;
        if (/^\s*#\s*include\s*["<]/.test(before)) {
          const path = host.pathOf(model);
          const entries = await host.listDir(path.slice(0, path.lastIndexOf('/'))).catch(() => []);
          includeFiles = entries.filter((e) => !e.directory && e.path !== path).map((e) => e.path.slice(e.path.lastIndexOf('/') + 1));
        }
        const result = await ask<CompletionDto>('completion', model, { position, includeFiles }, token);
        if (!result) return { suggestions: [], incomplete: true };
        const list = toCompletionList(monaco, result);
        terminateVoidCalls(list.suggestions, model.getValue(), model.getOffsetAt({ lineNumber: result.range.startLineNumber, column: result.range.startColumn }), model.getLineContent(position.lineNumber).slice(position.column - 1));
        return list;
      },
    }),
    L.registerHoverProvider(GLSL, {
      async provideHover(model, position, token) {
        const h = await ask<{ range: IRange; contents: string[] }>('hover', model, { position }, token);
        return h ? { range: h.range, contents: h.contents.map((value) => ({ value })) } : null;
      },
    }),
    L.registerSignatureHelpProvider(GLSL, {
      signatureHelpTriggerCharacters: ['(', ','],
      signatureHelpRetriggerCharacters: [','],
      async provideSignatureHelp(model, position, token) {
        const s = await ask<{ signatures: { label: string; documentation: string; parameters: [number, number][] }[]; activeSignature: number; activeParameter: number }>('signature', model, { position }, token);
        if (!s) return null;
        return {
          value: {
            activeSignature: s.activeSignature,
            activeParameter: s.activeParameter,
            signatures: s.signatures.map((x) => ({ label: x.label, documentation: { value: x.documentation }, parameters: x.parameters.map((label) => ({ label })) })),
          },
          dispose() {},
        };
      },
    }),
    L.registerDefinitionProvider(GLSL, { provideDefinition: navigation('definition') }),
    L.registerDeclarationProvider(GLSL, { provideDeclaration: navigation('declaration') }),
    L.registerTypeDefinitionProvider(GLSL, { provideTypeDefinition: navigation('typeDefinition') }),
    L.registerReferenceProvider(GLSL, {
      async provideReferences(model, position, context, token) {
        const list = await ask<LocationDto[]>('references', model, { position, includeDeclaration: context.includeDeclaration }, token);
        return (list ?? []).map((l) => toLocation(model, l));
      },
    }),
    L.registerDocumentHighlightProvider(GLSL, {
      async provideDocumentHighlights(model, position, token) {
        const list = await ask<{ range: IRange; write: boolean }[]>('highlights', model, { position }, token);
        return (list ?? []).map((h) => ({ range: h.range, kind: h.write ? L.DocumentHighlightKind.Write : L.DocumentHighlightKind.Read }));
      },
    }),
    L.registerRenameProvider(GLSL, {
      async resolveRenameLocation(model, position, token) {
        const r = await ask<{ range?: IRange; text?: string; reason?: string }>('prepareRename', model, { position }, token);
        if (r?.range && r.text !== undefined) return { range: r.range, text: r.text };
        return { range: { startLineNumber: position.lineNumber, startColumn: position.column, endLineNumber: position.lineNumber, endColumn: position.column }, text: '', rejectReason: r?.reason ?? 'The shader is still being analysed. Try again.' };
      },
      async provideRenameEdits(model, position, newName, token) {
        const r = await ask<{ edits?: FileEditDto[]; reason?: string }>('rename', model, { position, newName }, token);
        if (!r?.edits) return { edits: [], rejectReason: r?.reason ?? 'Rename failed.' };
        const own = host.pathOf(model);
        // Edits that reach into include files go through the application, which opens them and offers one undo.
        if (r.edits.some((e) => e.path !== own)) {
          await host.applyFileEdits(`Rename to ${newName}`, r.edits);
          return { edits: [] };
        }
        return workspaceEdit(model, r.edits);
      },
    }),
    L.registerDocumentSymbolProvider(GLSL, {
      displayName: 'GLSL',
      async provideDocumentSymbols(model, token) {
        const symbols = await ask<SymbolDto[]>('symbols', model, {}, token);
        return toDocumentSymbols(monaco, symbols ?? []);
      },
    }),
    L.registerFoldingRangeProvider(GLSL, {
      async provideFoldingRanges(model, _context, token) {
        const list = await ask<{ start: number; end: number; kind?: string }[]>('folding', model, {}, token);
        // null lets Monaco fall back to indentation folding (large files).
        return list?.map((f) => ({ start: f.start, end: f.end, kind: f.kind === 'comment' ? L.FoldingRangeKind.Comment : f.kind === 'region' ? L.FoldingRangeKind.Region : undefined })) ?? null;
      },
    }),
    L.registerSelectionRangeProvider(GLSL, {
      async provideSelectionRanges(model, positions, token) {
        const lists = await ask<IRange[][]>('selection', model, { positions }, token);
        return (lists ?? []).map((list) => list.map((range) => ({ range })));
      },
    }),
    L.registerDocumentSemanticTokensProvider(GLSL, {
      onDidChange: refresh.event,
      getLegend: () => SEMANTIC_LEGEND,
      async provideDocumentSemanticTokens(model, _last, token) {
        if (!host.flag('semanticHighlighting')) return { data: new Uint32Array() };
        const r = await ask<{ data: Uint32Array }>('semanticTokens', model, {}, token);
        return r ? { data: r.data } : null;
      },
      releaseDocumentSemanticTokens() {},
    }),
    L.registerDocumentRangeSemanticTokensProvider(GLSL, {
      getLegend: () => SEMANTIC_LEGEND,
      async provideDocumentRangeSemanticTokens(model, range, token) {
        if (!host.flag('semanticHighlighting')) return { data: new Uint32Array() };
        const r = await ask<{ data: Uint32Array }>('semanticTokens', model, { range }, token);
        return r ? { data: r.data } : null;
      },
    }),
    L.registerInlayHintsProvider(GLSL, {
      onDidChangeInlayHints: refresh.event,
      async provideInlayHints(model, range, token) {
        const inlay = Object.fromEntries(INLAY_KINDS.map((k) => [k, host.flag(`inlayHints.${k}`)]));
        const list = await ask<{ position: Monaco.IPosition; label: string; kind: string; before: boolean }[]>('inlay', model, { range, inlay }, token);
        return {
          hints: (list ?? []).map((h) => ({ position: h.position, label: h.label, kind: h.kind === 'parameter' ? L.InlayHintKind.Parameter : L.InlayHintKind.Type, paddingLeft: !h.before, paddingRight: h.before })),
          dispose() {},
        };
      },
    }),
    L.registerColorProvider(GLSL, {
      async provideDocumentColors(model, token) {
        return (await ask<Monaco.languages.IColorInformation[]>('colors', model, {}, token)) ?? [];
      },
      async provideColorPresentations(model, info, token) {
        const edits = await ask<EditDto[]>('colorPresentations', model, { range: info.range, color: info.color }, token);
        return (edits ?? []).map((e) => ({ label: e.text, textEdit: e }));
      },
    }),
    L.registerLinkProvider(GLSL, {
      async provideLinks(model, token) {
        const list = await ask<{ range: IRange; path: string }[]>('links', model, {}, token);
        return {
          links: (list ?? []).map((l) => {
            const url = host.uriOf(l.path);
            targets.add(url.toString());
            return { range: l.range, url, tooltip: `Open ${l.path}` };
          }),
        };
      },
    }),
    L.registerCodeActionProvider(GLSL, {
      async provideCodeActions(model, range, context, token) {
        const list = await ask<{ title: string; kind: string; preferred: boolean; diagnosticCode?: string; edits: EditDto[] }[]>('codeActions', model, { range }, token);
        const actions: Monaco.languages.CodeAction[] = (list ?? []).map((a) => ({
          title: a.title,
          kind: a.kind,
          isPreferred: a.preferred,
          diagnostics: context.markers.filter((m) => m.code === a.diagnosticCode),
          edit: workspaceEdit(model, a.edits),
        }));
        const codes = [...new Set(context.markers.map((m) => (typeof m.code === 'string' ? m.code : m.code?.value)).filter((c): c is string => !!c?.startsWith('GLSL')))];
        for (const code of codes) actions.push({ title: `Explain ${code}`, kind: 'quickfix', command: { id: 'glsl.explain', title: 'Explain', arguments: [code] } });
        const fixable = (list ?? []).filter((a) => a.kind === 'quickfix' && a.preferred);
        if (fixable.length > 1) {
          // "Fix all": preferred fixes whose edits do not overlap an earlier one.
          const all: EditDto[] = [];
          for (const fix of fixable) if (!fix.edits.some((e) => all.some((o) => overlaps(e.range, o.range)))) all.push(...fix.edits);
          actions.push({ title: 'Fix all auto-fixable problems here', kind: 'source.fixAll', edit: workspaceEdit(model, all) });
        }
        const only = context.only;
        return { actions: only ? actions.filter((a) => a.kind?.startsWith(only)) : actions, dispose() {} };
      },
    }),
    L.registerDocumentFormattingEditProvider(GLSL, {
      displayName: 'GLSL',
      async provideDocumentFormattingEdits(model, options, token) {
        return textEdits(await ask<EditDto[]>('format', model, { options: formatOptions(model, options) }, token));
      },
    }),
    L.registerDocumentRangeFormattingEditProvider(GLSL, {
      displayName: 'GLSL',
      async provideDocumentRangeFormattingEdits(model, range, options, token) {
        return textEdits(await ask<EditDto[]>('formatRange', model, { range, options: formatOptions(model, options) }, token));
      },
    }),
    L.registerOnTypeFormattingEditProvider(GLSL, {
      autoFormatTriggerCharacters: ['}', ';'],
      async provideOnTypeFormattingEdits(model, position, ch, options, token) {
        return textEdits(await ask<EditDto[]>('formatOnType', model, { position, ch, options: formatOptions(model, options) }, token));
      },
    }),
    L.registerCodeLensProvider(GLSL, {
      async provideCodeLenses(model, token) {
        if (!host.flag('codeLens.references')) return { lenses: [], dispose() {} };
        const list = await ask<{ range: IRange; count: number }[]>('referenceCounts', model, {}, token);
        return { lenses: (list ?? []).map((l) => ({ range: l.range, command: { id: '', title: `${l.count} reference${l.count === 1 ? '' : 's'}` } })), dispose() {} };
      },
    }),
    monaco.editor.registerCommand('glsl.explain', (_accessor, code: string) => {
      void controller.client.request<string>('explain', '', { code }).then((text) => text && host.showText(code, text));
    }),
    monaco.editor.registerEditorOpener({
      openCodeEditor(_source, resource, at) {
        if (!targets.has(resource.toString())) return false;
        const s = at as Partial<Monaco.IRange & Monaco.IPosition> | undefined;
        host.openFile(resource.fsPath.replace(/\\/g, '/'), s?.startLineNumber ?? s?.lineNumber, s?.startColumn ?? s?.column);
        return true;
      },
    }),
    monaco.editor.registerLinkOpener({
      open(resource) {
        if (!targets.has(resource.toString())) return false;
        host.openFile(resource.fsPath.replace(/\\/g, '/'));
        return true;
      },
    }),
  ];
}
