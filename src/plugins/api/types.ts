/**
 * Kekenik Code plugin API, version 1.
 *
 * RULES FOR THIS FOLDER
 *  - ZERO imports from the application (this folder is published later as the SDK's type package).
 *  - Everything is a plain, editor-neutral DTO so the same shapes cross the Worker RPC boundary (Tier C) unchanged.
 *
 * COORDINATE SYSTEM (one choice, used everywhere): lines and columns are **1-based**, columns count UTF-16 code
 * units (exactly like Monaco and like the repository's LSP layer). `Range.end` is exclusive.
 */

export const API_VERSION = 1;

/* ------------------------------------------------------------------------------------------ basics */

export interface Disposable {
  dispose(): void;
}

export type Event<T> = (listener: (e: T) => void) => Disposable;

/** Everything pushed into `ctx.subscriptions` is disposed when the plugin deactivates. */
export interface DisposableStoreLike extends Disposable {
  add<T extends Disposable>(item: T): T;
}

export interface CancellationToken {
  readonly isCancellationRequested: boolean;
  onCancellationRequested(listener: () => void): Disposable;
}

export type MaybePromise<T> = T | Promise<T>;
export type ProviderResult<T> = MaybePromise<T | null | undefined>;

/* ------------------------------------------------------------------------------------- permissions */

export const PERMISSIONS = [
  'workspace.read',
  'workspace.write',
  /** Reserved: Tier A only for now. */
  'process.spawn',
  /** Reserved: used by the marketplace client. */
  'network.registry',
  'ui.statusBar',
  'editor.language',
  'editor.commands',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

/* ---------------------------------------------------------------------------------------- geometry */

export interface Position {
  /** 1-based. */
  line: number;
  /** 1-based, UTF-16 code units. */
  column: number;
}

export interface Range {
  start: Position;
  /** Exclusive. */
  end: Position;
}

export interface TextEdit {
  range: Range;
  newText: string;
}

/** Immutable snapshot of an open document. */
export interface TextDocument {
  readonly uri: string;
  /** Absolute, forward-slash path. */
  readonly path: string;
  readonly languageId: string;
  /** Increases on every edit. Used by the host to drop stale provider answers. */
  readonly version: number;
  readonly lineCount: number;
  getText(): string;
  /** 1-based line number; returns '' outside the document. */
  lineAt(line: number): string;
}

/** Language ids a provider applies to; `'*'` means every language. */
export type DocumentSelector = string | readonly string[];

/* --------------------------------------------------------------------------------- language features */

export type CompletionKind =
  | 'text' | 'method' | 'function' | 'constructor' | 'field' | 'variable' | 'class' | 'interface' | 'module'
  | 'property' | 'unit' | 'value' | 'enum' | 'keyword' | 'snippet' | 'color' | 'file' | 'reference' | 'folder'
  | 'enumMember' | 'constant' | 'struct' | 'event' | 'operator' | 'typeParameter';

export interface CompletionItem {
  label: string;
  kind?: CompletionKind;
  detail?: string;
  /** Markdown. */
  documentation?: string;
  insertText?: string;
  /** `snippet` enables `$1`, `${2:name}` placeholders. */
  insertTextFormat?: 'plain' | 'snippet';
  sortText?: string;
  filterText?: string;
  /** Replaces the word at the cursor when omitted. */
  range?: Range;
  commitCharacters?: string[];
}

export interface CompletionItemProvider {
  triggerCharacters?: string[];
  provideCompletionItems(doc: TextDocument, position: Position, token: CancellationToken): ProviderResult<CompletionItem[]>;
}

export interface Hover {
  /** Markdown strings. */
  contents: string[];
  range?: Range;
}
export interface HoverProvider {
  provideHover(doc: TextDocument, position: Position, token: CancellationToken): ProviderResult<Hover>;
}

export interface ParameterInformation {
  label: string;
  documentation?: string;
}
export interface SignatureInformation {
  label: string;
  documentation?: string;
  parameters: ParameterInformation[];
}
export interface SignatureHelp {
  signatures: SignatureInformation[];
  activeSignature: number;
  activeParameter: number;
}
export interface SignatureHelpProvider {
  triggerCharacters?: string[];
  provideSignatureHelp(doc: TextDocument, position: Position, token: CancellationToken): ProviderResult<SignatureHelp>;
}

export interface Location {
  uri: string;
  range: Range;
}
export interface DefinitionProvider {
  provideDefinition(doc: TextDocument, position: Position, token: CancellationToken): ProviderResult<Location[]>;
}
export interface ReferenceProvider {
  provideReferences(doc: TextDocument, position: Position, includeDeclaration: boolean, token: CancellationToken): ProviderResult<Location[]>;
}
export interface RenameProvider {
  /** Edits are limited to the current document. */
  provideRenameEdits(doc: TextDocument, position: Position, newName: string, token: CancellationToken): ProviderResult<TextEdit[]>;
}

export type SymbolKind =
  | 'file' | 'module' | 'namespace' | 'package' | 'class' | 'method' | 'property' | 'field' | 'constructor' | 'enum'
  | 'interface' | 'function' | 'variable' | 'constant' | 'string' | 'number' | 'boolean' | 'array' | 'object' | 'key'
  | 'null' | 'enumMember' | 'struct' | 'event' | 'operator' | 'typeParameter';
export interface DocumentSymbol {
  name: string;
  detail?: string;
  kind: SymbolKind;
  range: Range;
  selectionRange: Range;
  children?: DocumentSymbol[];
}
export interface DocumentSymbolProvider {
  provideDocumentSymbols(doc: TextDocument, token: CancellationToken): ProviderResult<DocumentSymbol[]>;
}

export interface FoldingRange {
  /** 1-based first and last line of the folded region. */
  startLine: number;
  endLine: number;
  kind?: 'comment' | 'imports' | 'region';
}
export interface FoldingRangeProvider {
  provideFoldingRanges(doc: TextDocument, token: CancellationToken): ProviderResult<FoldingRange[]>;
}

export interface SelectionRange {
  range: Range;
  parent?: SelectionRange;
}
export interface SelectionRangeProvider {
  provideSelectionRanges(doc: TextDocument, positions: Position[], token: CancellationToken): ProviderResult<SelectionRange[]>;
}

export interface SemanticTokensLegend {
  tokenTypes: string[];
  tokenModifiers: string[];
}
export interface SemanticTokens {
  /** LSP encoding: groups of five integers (deltaLine, deltaStart, length, type, modifierBits), 0-based. */
  data: number[];
}
export interface DocumentSemanticTokensProvider {
  legend: SemanticTokensLegend;
  provideDocumentSemanticTokens(doc: TextDocument, token: CancellationToken): ProviderResult<SemanticTokens>;
}

export interface CodeAction {
  title: string;
  kind?: string;
  isPreferred?: boolean;
  edits: TextEdit[];
}
export interface CodeActionProvider {
  provideCodeActions(doc: TextDocument, range: Range, token: CancellationToken): ProviderResult<CodeAction[]>;
}

export interface DocumentFormattingProvider {
  provideDocumentFormattingEdits(doc: TextDocument, options: { tabSize: number; insertSpaces: boolean }, token: CancellationToken): ProviderResult<TextEdit[]>;
}

export interface InlayHint {
  position: Position;
  label: string;
  kind?: 'type' | 'parameter';
  paddingLeft?: boolean;
  paddingRight?: boolean;
}
export interface InlayHintsProvider {
  provideInlayHints(doc: TextDocument, range: Range, token: CancellationToken): ProviderResult<InlayHint[]>;
}

export interface Color {
  /** 0..1 each. */
  r: number;
  g: number;
  b: number;
  a: number;
}
export interface ColorInformation {
  range: Range;
  color: Color;
}
export interface ColorPresentation {
  label: string;
}
export interface ColorProvider {
  provideDocumentColors(doc: TextDocument, token: CancellationToken): ProviderResult<ColorInformation[]>;
  provideColorPresentations(color: Color, range: Range, token: CancellationToken): ProviderResult<ColorPresentation[]>;
}

export interface DocumentHighlight {
  range: Range;
  kind?: 'text' | 'read' | 'write';
}
export interface DocumentHighlightProvider {
  provideDocumentHighlights(doc: TextDocument, position: Position, token: CancellationToken): ProviderResult<DocumentHighlight[]>;
}

export type DiagnosticSeverity = 'error' | 'warning' | 'info' | 'hint';
export interface Diagnostic {
  range: Range;
  message: string;
  severity: DiagnosticSeverity;
  code?: string | number;
  source?: string;
}
export interface DiagnosticCollection extends Disposable {
  readonly name: string;
  set(uri: string, diagnostics: readonly Diagnostic[]): void;
  delete(uri: string): void;
  clear(): void;
}

/* -------------------------------------------------------------------------------- contribution data */

export interface LanguageRegistration {
  id: string;
  label?: string;
  aliases?: string[];
  /** With the leading dot, e.g. `.glsl`. */
  extensions?: string[];
  filenames?: string[];
  /**
   * For ambiguous extensions (`.inc`, `.h`): the file is only claimed when its first 4 KiB contain at least one marker.
   * Plain substrings, never regular expressions.
   */
  contentSniffer?: string[];
  iconName?: string;
}

/* ------------------------------------------------------------------------------------------ the context */

export interface OutputChannel {
  info(message: string): void;
  warn(message: string): void;
  error(message: string): void;
}

export interface PluginStorage {
  get<T = unknown>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<void>;
  keys(): Promise<string[]>;
}

export interface StatusBarItemOptions {
  id: string;
  alignment?: 'left' | 'right';
  priority?: number;
}
export interface StatusBarItem extends Disposable {
  text: string;
  tooltip?: string;
  /** Id of a command to run on click. */
  command?: string;
  show(): void;
  hide(): void;
}

export interface PluginManifestInfo {
  id: string;
  name: string;
  version: string;
  publisher: string;
  kind: 'builtin' | 'declarative' | 'code';
}

export interface SmartTypingOptions {
  /** Where Enter after `{` puts the brace. Default `allman`. */
  braceStyle?: 'allman' | 'keep';
  /** Smart Enter and Complete Statement (Ctrl+Shift+Enter). Default true. */
  smartEnter?: boolean;
  /** `;` jumps over closing brackets to the end of the statement. Default true. */
  smartSemicolon?: boolean;
  /** Pair `<` with `>` in type positions. Default false. */
  angleBrackets?: boolean;
  /** Add `()` to plain function completions. Default true. */
  callParentheses?: boolean;
}

export interface PluginContext<TMonaco = never> {
  readonly subscriptions: DisposableStoreLike;
  readonly manifest: PluginManifestInfo;
  /** Absolute path of the installed package folder (empty for built-ins). */
  readonly extensionPath: string;
  readonly storage: PluginStorage;
  readonly log: OutputChannel;
  /** Tier A only. Absent (undefined) for Tier B/C. */
  readonly monaco?: TMonaco;

  readonly commands: {
    register(id: string, handler: (...args: unknown[]) => unknown): Disposable;
    execute(id: string, ...args: unknown[]): Promise<boolean>;
  };

  readonly settings: {
    /** Own namespace only: `get('level')` reads `plugin.<id>.level`. */
    get<T = unknown>(key: string): T | undefined;
    onDidChange(key: string, listener: (value: unknown) => void): Disposable;
  };

  readonly window: {
    showInformation(message: string, ...actions: string[]): Promise<string | undefined>;
    showWarning(message: string, ...actions: string[]): Promise<string | undefined>;
    showError(message: string, ...actions: string[]): Promise<string | undefined>;
    readonly statusBar: { createItem(options: StatusBarItemOptions): StatusBarItem };
  };

  readonly workspace: {
    /** Null when no folder is open. */
    readonly rootPath: string | null;
    /** Needs `workspace.read` and a trusted workspace. */
    readFile(path: string): Promise<string>;
  };

  readonly languages: {
    registerLanguage(language: LanguageRegistration): Disposable;
    /**
     * Turns on the editor's smart typing for a C-like language: Smart Enter, Complete Statement, smart `;`, Tab-out and
     * `()` on function completions (`;` too when `detail` starts with `void`). Needs `editor.language`.
     */
    registerSmartTyping(languageId: string, options?: SmartTypingOptions): Disposable;
    registerCompletionItemProvider(selector: DocumentSelector, provider: CompletionItemProvider): Disposable;
    registerHoverProvider(selector: DocumentSelector, provider: HoverProvider): Disposable;
    registerSignatureHelpProvider(selector: DocumentSelector, provider: SignatureHelpProvider): Disposable;
    registerDefinitionProvider(selector: DocumentSelector, provider: DefinitionProvider): Disposable;
    registerReferenceProvider(selector: DocumentSelector, provider: ReferenceProvider): Disposable;
    registerRenameProvider(selector: DocumentSelector, provider: RenameProvider): Disposable;
    registerDocumentSymbolProvider(selector: DocumentSelector, provider: DocumentSymbolProvider): Disposable;
    registerFoldingRangeProvider(selector: DocumentSelector, provider: FoldingRangeProvider): Disposable;
    registerSelectionRangeProvider(selector: DocumentSelector, provider: SelectionRangeProvider): Disposable;
    registerDocumentSemanticTokensProvider(selector: DocumentSelector, provider: DocumentSemanticTokensProvider): Disposable;
    registerCodeActionProvider(selector: DocumentSelector, provider: CodeActionProvider): Disposable;
    registerDocumentFormattingProvider(selector: DocumentSelector, provider: DocumentFormattingProvider): Disposable;
    registerInlayHintsProvider(selector: DocumentSelector, provider: InlayHintsProvider): Disposable;
    registerColorProvider(selector: DocumentSelector, provider: ColorProvider): Disposable;
    registerDocumentHighlightProvider(selector: DocumentSelector, provider: DocumentHighlightProvider): Disposable;
    createDiagnosticCollection(name: string): DiagnosticCollection;
  };

  readonly editor: {
    readonly onDidOpenDocument: Event<TextDocument>;
    readonly onDidChangeDocument: Event<TextDocument>;
    readonly onDidCloseDocument: Event<TextDocument>;
    getActiveDocument(): TextDocument | undefined;
  };
}

export interface PluginModule<TMonaco = never> {
  /** Tier A: ask the host to load Monaco (lazily) and pass it as `ctx.monaco`. */
  needsMonaco?: boolean;
  activate(ctx: PluginContext<TMonaco>): void | Promise<void>;
  deactivate?(): void | Promise<void>;
}

/** The provider kinds that can be registered (also the RPC method names for Tier C). */
export type ProviderKind =
  | 'completion' | 'hover' | 'signatureHelp' | 'definition' | 'references' | 'rename' | 'documentSymbols'
  | 'foldingRanges' | 'selectionRanges' | 'semanticTokens' | 'codeActions' | 'formatting' | 'inlayHints' | 'colors'
  | 'documentHighlights';
