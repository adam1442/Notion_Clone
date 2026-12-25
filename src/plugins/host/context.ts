import type { DisposableStore } from '@/core/disposable';
import { registerSmartTyping } from '@/features/editor/intelligence/profiles';
import { isUnder } from '@/platform/path';
import type {
  Disposable, DocumentSelector, Permission, PluginContext, PluginStorage, ProviderKind, SmartTypingOptions, StatusBarItem, TextDocument,
} from '../api/types';
import type { CommandBinder } from '../contributions/apply';
import type { PluginManifest } from '../packaging/manifestTypes';
import type { HostDocument, HostEnv, ProviderImpl } from './env';
import type { PluginLog } from './pluginLog';

export class PermissionError extends Error {
  constructor(readonly pluginId: string, readonly permission: Permission, what: string) {
    super(`Plugin "${pluginId}" tried to ${what} but did not declare (or the user did not grant) the "${permission}" permission`);
    this.name = 'PermissionError';
  }
}

/** Immutable snapshot DTO of a host document. */
export function toTextDocument(doc: HostDocument): TextDocument {
  const text = doc.text();
  let lines: string[] | null = null;
  const split = (): string[] => (lines ??= text.split(/\r\n|\r|\n/));
  return {
    uri: doc.uri,
    path: doc.path,
    languageId: doc.languageId,
    version: doc.version,
    get lineCount() {
      return split().length;
    },
    getText: () => text,
    lineAt: (line: number) => split()[line - 1] ?? '',
  };
}

/** Context method → provider kind. One table instead of fifteen copies of the same wrapper. */
export const PROVIDER_REGISTRATIONS: Record<string, ProviderKind> = {
  registerCompletionItemProvider: 'completion',
  registerHoverProvider: 'hover',
  registerSignatureHelpProvider: 'signatureHelp',
  registerDefinitionProvider: 'definition',
  registerReferenceProvider: 'references',
  registerRenameProvider: 'rename',
  registerDocumentSymbolProvider: 'documentSymbols',
  registerFoldingRangeProvider: 'foldingRanges',
  registerSelectionRangeProvider: 'selectionRanges',
  registerDocumentSemanticTokensProvider: 'semanticTokens',
  registerCodeActionProvider: 'codeActions',
  registerDocumentFormattingProvider: 'formatting',
  registerInlayHintsProvider: 'inlayHints',
  registerColorProvider: 'colors',
  registerDocumentHighlightProvider: 'documentHighlights',
};

export interface ContextArgs {
  manifest: PluginManifest;
  /** Permissions in force. Built-ins get everything; Tier C only what was declared AND consented. */
  granted: ReadonlySet<Permission>;
  env: HostEnv;
  storage: PluginStorage;
  log: PluginLog;
  /** The host-owned store: every registration made through the context ends up here and dies on deactivate. */
  owned: DisposableStore;
  extensionPath: string;
  /** Tier A only. */
  monaco?: unknown;
  /** Declared commands whose handler is bound to the manifest's palette entry instead of a new action. */
  binder?: CommandBinder;
}

const settingKey = (pluginId: string, key: string): string => `plugin.${pluginId}.${key}`;

/**
 * Builds the public `PluginContext`. Every registration is wrapped so that
 *  - the required permission is checked (clear error otherwise),
 *  - the resulting disposable is also added to `owned` — a plugin that forgets to dispose is cleaned up anyway.
 * Tier C reuses this through the RPC bridge (`sandbox/workerRuntime.ts`), so both tiers share one enforcement point.
 */
export function createContext(args: ContextArgs): PluginContext<unknown> {
  const { manifest, granted, env, owned, log } = args;
  const id = manifest.id;
  const trusted = manifest.kind === 'builtin';
  const need = (permission: Permission, what: string): void => {
    if (!granted.has(permission)) throw new PermissionError(id, permission, what);
  };
  const track = <T extends Disposable>(d: T): T => owned.add(d);
  const ownCommand = (commandId: string): boolean => trusted || commandId.startsWith(`${id}.`);

  const languages: Record<string, unknown> = {
    registerLanguage: (language: Parameters<PluginContext['languages']['registerLanguage']>[0]) => {
      need('editor.language', 'register a language');
      return track(env.editor.registerLanguage(language, id));
    },
    registerSmartTyping: (languageId: string, options: SmartTypingOptions = {}) => {
      need('editor.language', 'register smart typing');
      // Only known keys with the right types: the options may come from a sandboxed worker.
      const profile: SmartTypingOptions = {};
      if (options.braceStyle === 'keep' || options.braceStyle === 'allman') profile.braceStyle = options.braceStyle;
      for (const key of ['smartEnter', 'smartSemicolon', 'angleBrackets', 'callParentheses'] as const) if (typeof options[key] === 'boolean') profile[key] = options[key];
      return track(registerSmartTyping(String(languageId), profile));
    },
    createDiagnosticCollection: (name: string) => {
      need('editor.language', 'create a diagnostic collection');
      const collection = env.editor.createDiagnosticCollection(`${id}/${name}`, id);
      track(collection);
      return collection;
    },
  };
  for (const [method, kind] of Object.entries(PROVIDER_REGISTRATIONS)) {
    languages[method] = (selector: DocumentSelector, impl: ProviderImpl): Disposable => {
      need('editor.language', `register a ${kind} provider`);
      const options = { triggerCharacters: impl.triggerCharacters as string[] | undefined, legend: impl.legend as never };
      return track(env.editor.registerProvider(kind, selector, impl, id, options));
    };
  }

  const show = (kind: 'info' | 'warning' | 'error') => (message: string, ...actions: string[]): Promise<string | undefined> =>
    new Promise((resolve) => {
      env.notify({
        kind,
        title: manifest.displayName,
        message,
        group: 'general',
        actions: actions.map((label) => ({ label, run: () => resolve(label) })),
      });
      if (actions.length === 0) resolve(undefined);
    });

  const eventOf = (subscribe: (l: (d: HostDocument) => void) => Disposable) => (listener: (doc: TextDocument) => void): Disposable =>
    track(subscribe((doc) => listener(toTextDocument(doc))));

  const context: PluginContext<unknown> = {
    subscriptions: owned,
    manifest: { id, name: manifest.name, version: manifest.version, publisher: manifest.publisher, kind: manifest.kind },
    extensionPath: args.extensionPath,
    storage: args.storage,
    log,
    monaco: trusted ? args.monaco : undefined,
    commands: {
      register(commandId, handler) {
        need('editor.commands', 'register a command');
        if (!ownCommand(commandId)) throw new Error(`Command ids of plugin "${id}" must start with "${id}."`);
        if (args.binder?.has(commandId)) return track(args.binder.bind(commandId, handler));
        const title = manifest.contributes.commands?.find((c) => c.id === commandId)?.title ?? commandId;
        return track(env.actions.register({ id: commandId, title, category: manifest.displayName, run: (a) => handler(a) }));
      },
      async execute(commandId, ...cmdArgs) {
        need('editor.commands', 'execute a command');
        if (!ownCommand(commandId)) throw new PermissionError(id, 'editor.commands', `execute the foreign command "${commandId}" (plugins may only execute their own commands)`);
        return env.actions.execute(commandId, cmdArgs.length <= 1 ? cmdArgs[0] : cmdArgs);
      },
    },
    settings: {
      get: <T,>(key: string) => env.settings.get(settingKey(id, key)) as T | undefined,
      onDidChange: (key, listener) => track(env.settings.onDidChange(settingKey(id, key), listener)),
    },
    window: {
      showInformation: show('info'),
      showWarning: show('warning'),
      showError: show('error'),
      statusBar: {
        createItem(options): StatusBarItem {
          need('ui.statusBar', 'create a status bar item');
          const handle = env.statusBar.create({ id: `${id}.${options.id}`, alignment: options.alignment ?? 'left', priority: options.priority ?? 0 });
          const state: { text: string; tooltip?: string; command?: string } = { text: '' };
          const push = (): void => handle.update({ ...state });
          const item: StatusBarItem = {
            get text() {
              return state.text;
            },
            set text(v: string) {
              state.text = v;
              push();
            },
            get tooltip() {
              return state.tooltip;
            },
            set tooltip(v: string | undefined) {
              state.tooltip = v;
              push();
            },
            get command() {
              return state.command;
            },
            set command(v: string | undefined) {
              // A click must not become a way around "plugins may only execute their own commands".
              if (v !== undefined && !ownCommand(v)) throw new PermissionError(id, 'editor.commands', `bind a status bar item to the foreign command "${v}"`);
              state.command = v;
              push();
            },
            show: () => handle.setVisible(true),
            hide: () => handle.setVisible(false),
            dispose: () => handle.dispose(),
          };
          track(handle);
          return item;
        },
      },
    },
    workspace: {
      get rootPath() {
        return env.workspace.rootPath();
      },
      async readFile(path) {
        need('workspace.read', 'read a workspace file');
        const root = env.workspace.rootPath();
        if (!root) throw new Error('No workspace folder is open');
        if (!env.workspace.isTrusted()) throw new Error('The workspace is not trusted: plugins cannot read its files (Workspace Trust)');
        if (!isUnder(root, path)) throw new Error(`"${path}" is outside the workspace`);
        return env.workspace.readFile(path);
      },
    },
    languages: languages as unknown as PluginContext['languages'],
    editor: {
      onDidOpenDocument: eventOf(env.documents.onDidOpen),
      onDidChangeDocument: eventOf(env.documents.onDidChange),
      onDidCloseDocument: eventOf(env.documents.onDidClose),
      getActiveDocument: () => {
        const doc = env.documents.active();
        return doc ? toTextDocument(doc) : undefined;
      },
    },
  };
  return context;
}
