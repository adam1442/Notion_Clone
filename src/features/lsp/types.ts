import type { Diagnostic, SemanticTokensLegend } from 'vscode-languageserver-types';

export type {
  CodeAction, CodeActionKind, CodeLens, Command, CompletionItem, CompletionList, CreateFile, DeleteFile, Diagnostic, DiagnosticRelatedInformation,
  DocumentHighlight, DocumentLink, DocumentSymbol, FoldingRange, FormattingOptions, Hover, InlayHint, Location, LocationLink, MarkedString,
  MarkupContent, Position, Range, RenameFile, SelectionRange, SemanticTokens, SemanticTokensDelta, SemanticTokensLegend, SignatureHelp,
  SignatureInformation, SymbolInformation, TextDocumentEdit, TextEdit, WorkspaceEdit, WorkspaceSymbol, AnnotatedTextEdit,
  CallHierarchyItem, CallHierarchyIncomingCall, CallHierarchyOutgoingCall, TypeHierarchyItem,
} from 'vscode-languageserver-types';

type Opt<T extends object = object> = boolean | T;

/** The subset of LSP `ServerCapabilities` this client understands. */
export interface ServerCapabilities {
  positionEncoding?: string;
  textDocumentSync?: number | { openClose?: boolean; change?: number; save?: boolean | { includeText?: boolean } };
  completionProvider?: { triggerCharacters?: string[]; allCommitCharacters?: string[]; resolveProvider?: boolean };
  hoverProvider?: Opt;
  signatureHelpProvider?: { triggerCharacters?: string[]; retriggerCharacters?: string[] };
  declarationProvider?: Opt;
  definitionProvider?: Opt;
  typeDefinitionProvider?: Opt;
  implementationProvider?: Opt;
  referencesProvider?: Opt;
  documentHighlightProvider?: Opt;
  documentSymbolProvider?: Opt;
  codeActionProvider?: Opt<{ codeActionKinds?: string[]; resolveProvider?: boolean }>;
  codeLensProvider?: { resolveProvider?: boolean };
  documentLinkProvider?: { resolveProvider?: boolean };
  documentFormattingProvider?: Opt;
  documentRangeFormattingProvider?: Opt;
  documentOnTypeFormattingProvider?: { firstTriggerCharacter: string; moreTriggerCharacter?: string[] };
  renameProvider?: Opt<{ prepareProvider?: boolean }>;
  foldingRangeProvider?: Opt;
  selectionRangeProvider?: Opt;
  linkedEditingRangeProvider?: Opt;
  callHierarchyProvider?: Opt;
  typeHierarchyProvider?: Opt;
  executeCommandProvider?: { commands: string[] };
  workspaceSymbolProvider?: Opt;
  semanticTokensProvider?: { legend: SemanticTokensLegend; full?: boolean | { delta?: boolean }; range?: boolean };
  inlayHintProvider?: Opt<{ resolveProvider?: boolean }>;
  diagnosticProvider?: { identifier?: string; interFileDependencies?: boolean; workspaceDiagnostics?: boolean };
  workspace?: { workspaceFolders?: { supported?: boolean } };
}

export interface Registration {
  id: string;
  method: string;
  registerOptions?: unknown;
}

export interface WorkspaceDescriptor {
  root: string;
  entryFile?: string;
  kind: 'none' | 'solution' | 'project' | 'folder';
  name: string;
}

export interface DotnetInfo {
  available: boolean;
  dotnetPath?: string;
  sdks: string[];
  /** `dotnet --list-runtimes` lines (desktop only; undefined = unknown). */
  runtimes?: string[];
}

export type DocumentDiagnosticReport =
  | { kind: 'full'; resultId?: string; items: Diagnostic[]; relatedDocuments?: Record<string, DocumentDiagnosticReport> }
  | { kind: 'unchanged'; resultId: string };

export interface WorkspaceDiagnosticReport {
  items: { uri: string; version?: number | null; kind: 'full' | 'unchanged'; resultId?: string; items?: Diagnostic[] }[];
}

/** LSP DiagnosticSeverity: 1 error, 2 warning, 3 information, 4 hint. 0 = none (used by decorations). */
export type SeverityLevel = 0 | 1 | 2 | 3 | 4;

/** Languages a running server is asked about. */
export const LSP_LANGUAGES = ['csharp', 'razor'] as const;

export interface LinkedEditingRangesResult {
  ranges: import('vscode-languageserver-types').Range[];
  wordPattern?: string;
}
