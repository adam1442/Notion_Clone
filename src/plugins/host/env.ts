import type { FileSystemService } from '@/platform/types';
import type { CancellationToken, DiagnosticCollection, Disposable, ProviderKind, SemanticTokensLegend } from '../api/types';
import type { ContributedFileIcon, ContributedLanguage, ContributedSemanticTokenScopes, ContributedSemanticTokenType, ConfigurationProperty } from '../packaging/manifestTypes';
import type { RpcTransport } from '../sandbox/rpc';

/**
 * Everything the plugin host needs from the application, as one narrow interface.
 * `src/plugins/appEnv.ts` implements it with the real registries; unit tests implement it with fakes — which is
 * why `src/plugins/host/*` never imports application modules (and runs in plain Node).
 */

/** A live document as the host sees it (the DTO given to plugins is derived from this). */
export interface HostDocument {
  uri: string;
  path: string;
  languageId: string;
  version: number;
  text(): string;
}

export interface DocumentsEnv {
  list(): HostDocument[];
  get(uri: string): HostDocument | undefined;
  active(): HostDocument | undefined;
  onDidOpen(listener: (doc: HostDocument) => void): Disposable;
  onDidChange(listener: (doc: HostDocument) => void): Disposable;
  onDidClose(listener: (doc: HostDocument) => void): Disposable;
  onDidChangeActive(listener: (doc: HostDocument | undefined) => void): Disposable;
}

export interface StatusBarHandle extends Disposable {
  update(props: { text: string; tooltip?: string; command?: string }): void;
  setVisible(visible: boolean): void;
}

export interface NotificationSpec {
  kind: 'info' | 'warning' | 'error' | 'success';
  title: string;
  message?: string;
  actions?: { label: string; run(): void }[];
  group?: string;
}

/** A provider implementation: an object with the `provide*` methods of the public API. */
export type ProviderImpl = Record<string, unknown>;

export interface ProviderOptions {
  triggerCharacters?: string[];
  legend?: SemanticTokensLegend;
}

export interface WorkerHandle {
  transport: RpcTransport;
  terminate(): void;
  /** Script errors (syntax errors, uncaught exceptions at load time). */
  onError(listener: (message: string) => void): void;
}

export interface PluginSettingDefinition extends ConfigurationProperty {
  key: string;
}

export interface HostEnv {
  appVersion: string;
  fs: FileSystemService;
  /** `<appData>/plugins`. */
  pluginsRoot(): Promise<string>;

  settings: {
    get(key: string): unknown;
    onDidChange(key: string, listener: (value: unknown) => void): Disposable;
    /** Registers typed definitions (key already namespaced `plugin.<id>.<name>`). */
    registerDefinitions(pluginId: string, defs: PluginSettingDefinition[]): Disposable;
  };
  notify(n: NotificationSpec): void;
  actions: {
    register(spec: { id: string; title: string; category?: string; run(args?: unknown): unknown }): Disposable;
    execute(id: string, args?: unknown): Promise<boolean>;
    has(id: string): boolean;
  };
  keybindings: { register(binding: { command: string; key: string; when?: string }): Disposable };
  statusBar: { create(spec: { id: string; alignment: 'left' | 'right'; priority: number; language?: string }): StatusBarHandle };
  documents: DocumentsEnv;
  workspace: {
    rootPath(): string | null;
    isTrusted(): boolean;
    readFile(path: string): Promise<string>;
    /** True when a file matching the glob exists below the workspace root. */
    containsFile(glob: string): Promise<boolean>;
  };
  editor: {
    registerLanguage(language: ContributedLanguage, pluginId: string): Disposable;
    setGrammar(languageId: string, grammar: unknown, pluginId: string): Disposable;
    setLanguageConfiguration(languageId: string, configuration: unknown, pluginId: string): Disposable;
    addSnippets(languageId: string, snippets: unknown, pluginId: string): Disposable;
    registerProvider(kind: ProviderKind, selector: string | readonly string[], impl: ProviderImpl, pluginId: string, options: ProviderOptions): Disposable;
    createDiagnosticCollection(name: string, pluginId: string): DiagnosticCollection;
    /** Append-only: indices of existing token types never change. */
    extendSemanticLegend(contribution: { types: ContributedSemanticTokenType[]; scopes: ContributedSemanticTokenScopes[] }, pluginId: string): Disposable;
    registerFileIcons(icons: ContributedFileIcon[], pluginId: string): Disposable;
    /** Tier A power access; resolves the real Monaco namespace (lazy). */
    getMonaco?(): Promise<unknown>;
  };
  /** Starts a blob worker from source text (`worker-src blob:`). */
  createWorker(source: string): WorkerHandle;
  /** Idle-time scheduling for startup activation (`requestIdleCallback` where available). */
  idle(job: () => void): void;
}

export type { CancellationToken };
