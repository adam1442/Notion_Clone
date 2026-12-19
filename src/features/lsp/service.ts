import type * as M from 'monaco-editor';
import type { CancellationToken } from '@/core/async';
import { debounce } from '@/core/async';
import { loadMonaco } from '@/features/editor/monaco/loader';
import type { ISymbolSource, SymbolNode } from '@/features/editor/service/EditorService';
import { EditorService } from '@/features/editor/service/EditorService';
import { fromFileUri, normalize, toFileUri } from '@/platform/path';
import { applyWorkspaceEdit, type ApplyResult } from './applyWorkspaceEdit';
import { ensureModels } from './adapters/navigation';
import { requestCodeActions, runCodeAction } from './adapters/codeActions';
import { guard, monacoUriOf, wireUri } from './adapters/convert';
import { spriteKind } from './adapters/kinds';
import { LanguageServerManager } from './LanguageServerManager';
import { symbolStore } from './stores/symbolStore';
import type { CallHierarchyIncomingCall, CallHierarchyItem, CallHierarchyOutgoingCall, DocumentSymbol, Location, LocationLink, SymbolInformation, TypeHierarchyItem, WorkspaceEdit, WorkspaceSymbol } from './types';

/** 1-based line/column — the same coordinates the editor uses everywhere else. */
export interface Pos { line: number; column: number }
export interface Span { startLine: number; startColumn: number; endLine: number; endColumn: number }
export interface LspLocation extends Span { path: string; uri: string }
export interface LspSymbol extends Span {
  name: string;
  detail?: string;
  /** LSP SymbolKind (1 = File … 26 = TypeParameter). */
  kind: number;
  /** Sprite id for `FileIcon`. */
  spriteKind: string;
  /** Position of the symbol's name (use this for navigation / rename); `startLine…` is the whole declaration extent. */
  nameLine: number;
  nameColumn: number;
  containerName?: string;
  path?: string;
  children: LspSymbol[];
}
/** A call-hierarchy / type-hierarchy node (1-based spans). Pass it back to `incomingCalls` / `supertypes` / … unchanged. */
export interface HierarchyItem extends Span {
  name: string;
  detail?: string;
  kind: number;
  spriteKind: string;
  path: string;
  uri: string;
  nameLine: number;
  nameColumn: number;
  /** The server's original item (sent back verbatim, including its `data`). */
  raw: CallHierarchyItem | TypeHierarchyItem;
}
export interface CallEdge { item: HierarchyItem; /** Call sites, relative to the *caller* for incoming calls and to the queried item for outgoing calls. */ fromRanges: Span[] }
export interface LspCodeAction { title: string; kind?: string; isPreferred: boolean; disabledReason?: string; run(): Promise<void> }

const span = (r: { start: { line: number; character: number }; end: { line: number; character: number } }): Span => ({ startLine: r.start.line + 1, startColumn: r.start.character + 1, endLine: r.end.line + 1, endColumn: r.end.character + 1 });
const lspPos = (p: Pos): { line: number; character: number } => ({ line: p.line - 1, character: p.column - 1 });

function toHItem(i: CallHierarchyItem | TypeHierarchyItem): HierarchyItem {
  return { name: i.name, detail: i.detail, kind: i.kind, spriteKind: spriteKind(i.kind), uri: i.uri, path: normalize(fromFileUri(i.uri)), nameLine: i.selectionRange.start.line + 1, nameColumn: i.selectionRange.start.character + 1, raw: i, ...span(i.range) };
}
function toLocation(l: Location | LocationLink): LspLocation {
  const link = 'targetUri' in l;
  const uri = link ? l.targetUri : l.uri;
  return { uri, path: normalize(fromFileUri(uri)), ...span(link ? l.targetSelectionRange : l.range) };
}
function toSymbol(s: DocumentSymbol | SymbolInformation | WorkspaceSymbol, path?: string): LspSymbol {
  if ('selectionRange' in s) return { name: s.name, detail: s.detail, kind: s.kind, spriteKind: spriteKind(s.kind), nameLine: s.selectionRange.start.line + 1, nameColumn: s.selectionRange.start.character + 1, path, ...span(s.range), children: (s.children ?? []).map((c) => toSymbol(c, path)) };
  const loc = s.location as { uri: string; range?: Parameters<typeof span>[0] };
  const p = normalize(fromFileUri(loc.uri));
  const sp = loc.range ? span(loc.range) : { startLine: 1, startColumn: 1, endLine: 1, endColumn: 1 };
  return { name: s.name, kind: s.kind, spriteKind: spriteKind(s.kind), containerName: s.containerName, path: p, nameLine: sp.startLine, nameColumn: sp.startColumn, ...sp, children: [] };
}

async function client(path?: string) {
  await LanguageServerManager.ensureStarted(path);
  return LanguageServerManager.client;
}

/** Programmatic language-intelligence API for Search Everywhere, Find Usages, Structure, "Refactor This", "Generate". */
export const LspService = {
  get isRunning(): boolean {
    return LanguageServerManager.running;
  },
  async documentSymbols(path: string): Promise<LspSymbol[]> {
    // The Roslyn server answers "Failed to get language" (and may stall) for .editorconfig / .csproj / NuGet.Config …: only ask for code files.
    if (!/\.(cs|csx|razor|cshtml|vb)$/i.test(path)) return [];
    const c = await client(path);
    if (!c) return [];
    const monaco = await loadMonaco();
    await ensureModels(monaco, [toFileUri(path)]);
    const res = await guard(c.request<(DocumentSymbol | SymbolInformation)[] | null>('textDocument/documentSymbol', { textDocument: { uri: toFileUri(path) } }), null, 'documentSymbol');
    if (res) symbolStore.set(toFileUri(path), res);
    return (res ?? []).map((s) => toSymbol(s, path));
  },
  async workspaceSymbols(query: string, token?: CancellationToken): Promise<LspSymbol[]> {
    const c = await client();
    if (!c || !c.supports('workspace/symbol')) return [];
    const res = await guard(c.request<(SymbolInformation | WorkspaceSymbol)[] | null>('workspace/symbol', { query }, token), null, 'workspace/symbol');
    return (res ?? []).map((s) => toSymbol(s));
  },
  async findReferences(path: string, pos: Pos, includeDeclaration = true, token?: CancellationToken): Promise<LspLocation[]> {
    const c = await client(path);
    if (!c) return [];
    const res = await guard(c.request<Location[] | null>('textDocument/references', { textDocument: { uri: toFileUri(path) }, position: lspPos(pos), context: { includeDeclaration } }, token), null, 'references');
    return (res ?? []).map(toLocation);
  },
  async definitionsAt(path: string, pos: Pos, token?: CancellationToken): Promise<LspLocation[]> {
    return navigate('textDocument/definition', path, pos, token);
  },
  async implementationsAt(path: string, pos: Pos, token?: CancellationToken): Promise<LspLocation[]> {
    return navigate('textDocument/implementation', path, pos, token);
  },
  async typeDefinitionsAt(path: string, pos: Pos, token?: CancellationToken): Promise<LspLocation[]> {
    return navigate('textDocument/typeDefinition', path, pos, token);
  },
  /** Call hierarchy roots at a position (usually one). Empty when the server has no `callHierarchyProvider`. */
  async prepareCallHierarchy(path: string, pos: Pos): Promise<HierarchyItem[]> {
    return prepareHierarchy('textDocument/prepareCallHierarchy', path, pos);
  },
  async incomingCalls(item: HierarchyItem): Promise<CallEdge[]> {
    const c = await client(item.path);
    const res = c ? await guard(c.request<CallHierarchyIncomingCall[] | null>('callHierarchy/incomingCalls', { item: item.raw }), null, 'callHierarchy/incomingCalls') : null;
    return (res ?? []).map((x) => ({ item: toHItem(x.from), fromRanges: x.fromRanges.map(span) }));
  },
  async outgoingCalls(item: HierarchyItem): Promise<CallEdge[]> {
    const c = await client(item.path);
    const res = c ? await guard(c.request<CallHierarchyOutgoingCall[] | null>('callHierarchy/outgoingCalls', { item: item.raw }), null, 'callHierarchy/outgoingCalls') : null;
    return (res ?? []).map((x) => ({ item: toHItem(x.to), fromRanges: x.fromRanges.map(span) }));
  },
  async prepareTypeHierarchy(path: string, pos: Pos): Promise<HierarchyItem[]> {
    return prepareHierarchy('textDocument/prepareTypeHierarchy', path, pos);
  },
  async supertypes(item: HierarchyItem): Promise<HierarchyItem[]> {
    return typeEdges('typeHierarchy/supertypes', item);
  },
  async subtypes(item: HierarchyItem): Promise<HierarchyItem[]> {
    return typeEdges('typeHierarchy/subtypes', item);
  },
  /** `null` when the symbol cannot be renamed. */
  async prepareRename(path: string, pos: Pos): Promise<{ placeholder: string; span: Span } | null> {
    const c = await client(path);
    if (!c || !c.supports('textDocument/prepareRename')) return null;
    const r = await guard(c.request<{ range: Parameters<typeof span>[0]; placeholder?: string } | Parameters<typeof span>[0] | null>('textDocument/prepareRename', { textDocument: { uri: toFileUri(path) }, position: lspPos(pos) }), null, 'prepareRename');
    if (!r) return null;
    const range = 'range' in r ? r.range : r;
    return { placeholder: 'placeholder' in r && r.placeholder ? r.placeholder : '', span: span(range) };
  },
  async rename(path: string, pos: Pos, newName: string): Promise<ApplyResult> {
    const c = await client(path);
    if (!c) return { applied: false, files: 0, edits: 0, failureReason: 'No language server' };
    const edit = await guard(c.request<WorkspaceEdit | null>('textDocument/rename', { textDocument: { uri: toFileUri(path) }, position: lspPos(pos), newName }), null, 'rename');
    if (!edit) return { applied: false, files: 0, edits: 0, failureReason: 'The server rejected the rename' };
    return applyWorkspaceEdit(edit, { label: `Rename to ${newName}`, verb: 'Renamed', toast: true });
  },
  async codeActionsAt(path: string, range: Span, only?: string[]): Promise<LspCodeAction[]> {
    const c = await client(path);
    if (!c) return [];
    const r = { start: { line: range.startLine - 1, character: range.startColumn - 1 }, end: { line: range.endLine - 1, character: range.endColumn - 1 } };
    const list = await requestCodeActions(c, toFileUri(path), r, only);
    return list.map((a) => ({
      title: a.title,
      kind: 'kind' in a ? a.kind : undefined,
      isPreferred: 'isPreferred' in a ? !!a.isPreferred : false,
      disabledReason: 'disabled' in a ? a.disabled?.reason : undefined,
      run: () => runCodeAction(c, a),
    }));
  },
  /** Raw JSON-RPC request to the running server (custom / metadata requests). Throws when no server is available. */
  async rawRequest<R>(method: string, params: unknown, path?: string): Promise<R> {
    const c = await client(path);
    if (!c) throw new Error('No language server is running.');
    return c.request<R>(method, params, undefined, 15000);
  },
  async organizeImports(path = EditorService.activePath ?? ''): Promise<boolean> {
    if (!path) return false;
    const acts = await LspService.codeActionsAt(path, { startLine: 1, startColumn: 1, endLine: 1, endColumn: 1 }, ['source.organizeImports']);
    if (!acts.length) return false;
    await acts[0].run();
    return true;
  },
};

async function prepareHierarchy(method: string, path: string, pos: Pos): Promise<HierarchyItem[]> {
  const c = await client(path);
  if (!c || !c.supports(method)) return [];
  const res = await guard(c.request<(CallHierarchyItem | TypeHierarchyItem)[] | null>(method, { textDocument: { uri: toFileUri(path) }, position: lspPos(pos) }), null, method);
  return (res ?? []).map(toHItem);
}
async function typeEdges(method: string, item: HierarchyItem): Promise<HierarchyItem[]> {
  const c = await client(item.path);
  const res = c ? await guard(c.request<TypeHierarchyItem[] | null>(method, { item: item.raw }), null, method) : null;
  return (res ?? []).map(toHItem);
}

async function navigate(method: string, path: string, pos: Pos, token?: CancellationToken): Promise<LspLocation[]> {
  const c = await client(path);
  if (!c || !c.supports(method)) return [];
  const res = await guard(c.request<Location | Location[] | LocationLink[] | null>(method, { textDocument: { uri: toFileUri(path) }, position: lspPos(pos) }, token), null, method);
  return (res ? (Array.isArray(res) ? res : [res]) : []).map(toLocation);
}

// ---------- breadcrumbs: ISymbolSource backed by the server ----------
function toNode(s: DocumentSymbol | SymbolInformation): SymbolNode {
  if ('selectionRange' in s) return { name: s.name, kind: spriteKind(s.kind), startLine: s.range.start.line + 1, endLine: s.range.end.line + 1, children: s.children?.map(toNode) };
  return { name: s.name, kind: spriteKind(s.kind), startLine: s.location.range.start.line + 1, endLine: s.location.range.end.line + 1 };
}

export function createSymbolSource(monaco: typeof M): ISymbolSource {
  const versions = new Map<string, { version: number; nodes: SymbolNode[] }>();
  return {
    async getSymbols(uri: string): Promise<SymbolNode[]> {
      const c = LanguageServerManager.client;
      const model = monaco.editor.getModel(monaco.Uri.parse(uri));
      if (!c || !model || !c.supports('textDocument/documentSymbol')) return [];
      const wire = wireUri(model);
      const hit = versions.get(wire);
      if (hit && hit.version === model.getVersionId()) return hit.nodes;
      const res = await guard(c.request<(DocumentSymbol | SymbolInformation)[] | null>('textDocument/documentSymbol', { textDocument: { uri: wire } }), null, 'documentSymbol');
      if (!res) return hit?.nodes ?? [];
      symbolStore.set(wire, res);
      const nodes = res.map(toNode);
      versions.set(wire, { version: model.getVersionId(), nodes });
      return nodes;
    },
    onDidChange(cb) {
      const pending = new Map<string, ReturnType<typeof debounce<[]>>>();
      return symbolStore.onDidChange.event((wire) => {
        let d = pending.get(wire);
        if (!d) {
          d = debounce(() => {
            const m = monaco.editor.getModel(monacoUriOf(monaco, wire));
            if (m) cb(m.uri.toString());
          }, 450);
          pending.set(wire, d);
        }
        d();
      });
    },
  };
}
