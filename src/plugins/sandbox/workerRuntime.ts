import type { CancellationToken, Disposable, DiagnosticCollection, Permission, PluginContext, PluginStorage, ProviderKind, StatusBarItem, TextDocument } from '../api/types';
import type { HostDocument, HostEnv, WorkerHandle } from '../host/env';
import type { PluginLog } from '../host/pluginLog';
import { validateContributes } from '../packaging/contributes';
import type { PluginManifest } from '../packaging/manifestTypes';
import { Issues, isRecord, formatIssues } from '../packaging/validation';
import prelude from './prelude.worker.js?raw';
import { createProviderProxy, isProviderKind, PROVIDER_TIMEOUT_MS, takesDocument } from './providerProxy';
import { PROVIDER_REGISTRATIONS } from '../host/context';
import { RpcCancelledError, RpcPeer, RpcTimeoutError } from './rpc';

/** Wraps the plugin source: prelude (RPC + lock-down) first, then the plugin as a CommonJS-style factory. */
export function buildWorkerSource(pluginSource: string): string {
  // The trailing newline protects against a plugin file that ends with a `//` comment.
  return `${prelude}\n;__kekenik_define(function (module, exports) {\n${pluginSource}\n});\n`;
}

export const MAX_RESULT_BYTES = 1024 * 1024;
export const MAX_SYNC_TEXT = 2 * 1024 * 1024;
const MAX_STATUS_ITEMS = 20;
const MAX_HUNG_CALLS = 3;

export interface RuntimeOptions {
  manifest: PluginManifest;
  /** The host-side, permission-gated context the worker's requests are executed against. */
  ctx: PluginContext<unknown>;
  storage: PluginStorage;
  granted: ReadonlySet<Permission>;
  env: HostEnv;
  log: PluginLog;
  source: string;
  extensionPath: string;
  activationTimeoutMs?: number;
  /** Reported once when the plugin misbehaves (permission violation, unresponsive worker, script error). */
  onFault(error: Error, fatal: boolean): void;
}

/**
 * Host side of a Tier C plugin: starts the blob worker, answers its requests through the gated context and turns the
 * host's provider calls into RPC with timeouts, cancellation, size caps and stale-version dropping.
 */
export class WorkerRuntime {
  private worker: WorkerHandle | null = null;
  private peer: RpcPeer | null = null;
  private readonly subscriptions: Disposable[] = [];
  private readonly providers = new Map<number, Disposable>();
  private readonly commands = new Map<string, Disposable>();
  private readonly languagesRegistered = new Map<string, Disposable>();
  private readonly smartTyping = new Map<string, Disposable>();
  private readonly diagnostics = new Map<string, DiagnosticCollection>();
  private readonly statusItems = new Map<number, StatusBarItem>();
  private readonly synced = new Map<string, number>();
  private consecutiveTimeouts = 0;
  private documentsSubscribed = false;
  private stopped = false;

  constructor(private readonly o: RuntimeOptions) {}

  get running(): boolean {
    return this.worker !== null && !this.stopped;
  }

  async start(): Promise<void> {
    const worker = this.o.env.createWorker(buildWorkerSource(this.o.source));
    this.worker = worker;
    const peer = new RpcPeer(worker.transport, { maxResultBytes: MAX_RESULT_BYTES });
    this.peer = peer;
    let scriptError: ((e: Error) => void) | null = null;
    const failed = new Promise<never>((_, reject) => (scriptError = reject));
    failed.catch(() => undefined);
    worker.onError((message) => {
      const error = new Error(`Script error: ${message}`);
      scriptError?.(error);
      if (!this.stopped) this.o.onFault(error, true);
    });
    this.wire(peer);
    const init = { manifest: this.o.ctx.manifest, extensionPath: this.o.extensionPath, rootPath: this.o.ctx.workspace.rootPath, settings: this.settingsSnapshot() };
    try {
      await Promise.race([peer.request('activate', init, { timeoutMs: this.o.activationTimeoutMs ?? 10_000 }), failed]);
    } catch (e) {
      await this.stop(false);
      throw e;
    }
    this.watchSettings();
  }

  /** Graceful when possible (plugin `deactivate`), always ends with the worker terminated and everything disposed. */
  async stop(graceful = true): Promise<void> {
    if (this.stopped) return;
    this.stopped = true;
    if (graceful && this.peer) {
      try {
        await this.peer.request('deactivate', undefined, { timeoutMs: 3000 });
      } catch (e) {
        this.o.log.warn(`deactivate failed: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    this.peer?.dispose('plugin stopped');
    this.worker?.terminate();
    for (const group of [this.subscriptions, this.providers.values(), this.commands.values(), this.languagesRegistered.values(), this.smartTyping.values(), this.diagnostics.values(), this.statusItems.values()]) {
      for (const d of Array.from(group as Iterable<Disposable>)) d.dispose();
    }
    this.subscriptions.length = 0;
    this.providers.clear();
    this.commands.clear();
    this.languagesRegistered.clear();
    this.smartTyping.clear();
    this.diagnostics.clear();
    this.statusItems.clear();
    this.worker = null;
    this.peer = null;
  }

  private settingsSnapshot(): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(this.o.manifest.contributes.configuration?.properties ?? {})) out[key] = this.o.ctx.settings.get(key);
    return out;
  }

  private watchSettings(): void {
    for (const key of Object.keys(this.o.manifest.contributes.configuration?.properties ?? {})) {
      this.subscriptions.push(this.o.ctx.settings.onDidChange(key, (value) => this.peer?.notify('settings.changed', { key, value })));
    }
  }

  /** Guards every worker → host message: failures are logged, never thrown into the application. */
  private guard(name: string, fn: (params: Record<string, unknown>) => void): (params: unknown) => void {
    return (params) => {
      try {
        if (!isRecord(params)) throw new Error('malformed message');
        fn(params);
      } catch (e) {
        const error = e instanceof Error ? e : new Error(String(e));
        this.o.log.error(`${name}: ${error.message}`);
        if (error.name === 'PermissionError') this.o.onFault(error, false);
      }
    };
  }

  private wire(peer: RpcPeer): void {
    const { ctx, log, storage } = this.o;
    peer.onNotification('log', this.guard('log', (p) => {
      const level = p.level === 'warn' || p.level === 'error' ? p.level : 'info';
      log[level](String(p.message));
    }));

    peer.onNotification('commands.register', this.guard('commands.register', (p) => {
      const id = String(p.id);
      this.commands.get(id)?.dispose();
      this.commands.set(id, ctx.commands.register(id, (...args) => peer.request('command.invoke', { id, args }, { timeoutMs: 30_000 })));
    }));
    peer.onNotification('commands.unregister', this.guard('commands.unregister', (p) => {
      this.commands.get(String(p.id))?.dispose();
      this.commands.delete(String(p.id));
    }));
    peer.onRequest('commands.execute', async (p) => {
      const q = p as { id: string; args?: unknown[] };
      return ctx.commands.execute(String(q.id), ...(Array.isArray(q.args) ? q.args : []));
    });

    peer.onNotification('languages.registerProvider', this.guard('languages.registerProvider', (p) => this.registerProvider(p)));
    peer.onNotification('languages.unregister', this.guard('languages.unregister', (p) => {
      this.providers.get(Number(p.providerId))?.dispose();
      this.providers.delete(Number(p.providerId));
    }));
    peer.onNotification('languages.registerLanguage', this.guard('languages.registerLanguage', (p) => {
      const issues = new Issues();
      validateContributes({ languages: [p] }, this.o.manifest.id, 'code', issues);
      if (!issues.ok) throw new Error(`invalid language: ${formatIssues(issues.errors)}`);
      const language = p as unknown as Parameters<PluginContext['languages']['registerLanguage']>[0];
      this.languagesRegistered.get(language.id)?.dispose();
      this.languagesRegistered.set(language.id, ctx.languages.registerLanguage(language));
    }));
    peer.onNotification('languages.unregisterLanguage', this.guard('languages.unregisterLanguage', (p) => {
      this.languagesRegistered.get(String(p.id))?.dispose();
      this.languagesRegistered.delete(String(p.id));
    }));

    peer.onNotification('languages.registerSmartTyping', this.guard('languages.registerSmartTyping', (p) => {
      const languageId = String(p.languageId);
      if (!this.smartTyping.has(languageId) && this.smartTyping.size >= 20) throw new Error('too many smart typing registrations');
      this.smartTyping.get(languageId)?.dispose();
      this.smartTyping.set(languageId, ctx.languages.registerSmartTyping(languageId, (p.options ?? {}) as Parameters<PluginContext['languages']['registerSmartTyping']>[1]));
    }));
    peer.onNotification('languages.unregisterSmartTyping', this.guard('languages.unregisterSmartTyping', (p) => {
      this.smartTyping.get(String(p.languageId))?.dispose();
      this.smartTyping.delete(String(p.languageId));
    }));

    const collection = (name: string): DiagnosticCollection => {
      let c = this.diagnostics.get(name);
      if (!c) {
        if (this.diagnostics.size >= 20) throw new Error('too many diagnostic collections');
        c = ctx.languages.createDiagnosticCollection(name);
        this.diagnostics.set(name, c);
      }
      return c;
    };
    peer.onNotification('diagnostics.set', this.guard('diagnostics.set', (p) => {
      if (!Array.isArray(p.diagnostics) || p.diagnostics.length > 5000) throw new Error('diagnostics must be an array of at most 5000 items');
      collection(String(p.name)).set(String(p.uri), p.diagnostics as never);
    }));
    peer.onNotification('diagnostics.delete', this.guard('diagnostics.delete', (p) => collection(String(p.name)).delete(String(p.uri))));
    peer.onNotification('diagnostics.clear', this.guard('diagnostics.clear', (p) => collection(String(p.name)).clear()));
    peer.onNotification('diagnostics.dispose', this.guard('diagnostics.dispose', (p) => {
      this.diagnostics.get(String(p.name))?.dispose();
      this.diagnostics.delete(String(p.name));
    }));

    peer.onNotification('statusBar.create', this.guard('statusBar.create', (p) => {
      if (this.statusItems.size >= MAX_STATUS_ITEMS) throw new Error('too many status bar items');
      const options = isRecord(p.options) ? p.options : {};
      this.statusItems.set(Number(p.handle), ctx.window.statusBar.createItem({
        id: String(options.id ?? p.handle),
        alignment: options.alignment === 'right' ? 'right' : 'left',
        priority: typeof options.priority === 'number' ? options.priority : 0,
      }));
    }));
    peer.onNotification('statusBar.update', this.guard('statusBar.update', (p) => {
      const item = this.statusItems.get(Number(p.handle));
      if (!item) return;
      item.text = String(p.text ?? '').slice(0, 60);
      item.tooltip = p.tooltip === undefined || p.tooltip === null ? undefined : String(p.tooltip).slice(0, 200);
      item.command = typeof p.command === 'string' ? p.command : undefined;
    }));
    peer.onNotification('statusBar.visibility', this.guard('statusBar.visibility', (p) => {
      const item = this.statusItems.get(Number(p.handle));
      if (p.visible === true) item?.show();
      else item?.hide();
    }));
    peer.onNotification('statusBar.dispose', this.guard('statusBar.dispose', (p) => {
      this.statusItems.get(Number(p.handle))?.dispose();
      this.statusItems.delete(Number(p.handle));
    }));

    peer.onRequest('window.show', (p) => {
      const q = p as { level: string; message: string; actions?: string[] };
      const actions = (Array.isArray(q.actions) ? q.actions : []).slice(0, 3).map((a) => String(a).slice(0, 40));
      const message = String(q.message).slice(0, 500);
      const fn = q.level === 'error' ? ctx.window.showError : q.level === 'warning' ? ctx.window.showWarning : ctx.window.showInformation;
      return fn(message, ...actions);
    });
    peer.onRequest('storage.get', (p) => storage.get(String((p as { key: string }).key)));
    peer.onRequest('storage.set', (p) => storage.set(String((p as { key: string }).key), (p as { value: unknown }).value));
    peer.onRequest('storage.delete', (p) => storage.delete(String((p as { key: string }).key)));
    peer.onRequest('storage.keys', () => storage.keys());
    peer.onRequest('workspace.readFile', (p) => ctx.workspace.readFile(String((p as { path: string }).path)));

    peer.onNotification('editor.subscribe', this.guard('editor.subscribe', () => this.subscribeDocuments()));
  }

  private registerProvider(p: Record<string, unknown>): void {
    if (!isProviderKind(p.kind)) throw new Error(`unknown provider kind "${String(p.kind)}"`);
    const kind = p.kind;
    const selector = typeof p.selector === 'string' ? p.selector : Array.isArray(p.selector) && p.selector.every((s) => typeof s === 'string') ? (p.selector as string[]) : null;
    if (!selector) throw new Error('selector must be a language id or an array of language ids');
    const providerId = Number(p.providerId);
    const options = isRecord(p.options) ? p.options : {};
    const proxy = createProviderProxy(kind, (method, args) => this.callProvider(providerId, kind, method, args));
    const trigger = Array.isArray(options.triggerCharacters) ? options.triggerCharacters.filter((c): c is string => typeof c === 'string' && c.length <= 2).slice(0, 20) : undefined;
    if (trigger) proxy.triggerCharacters = trigger;
    if (kind === 'semanticTokens') {
      const legend = isRecord(options.legend) ? options.legend : {};
      const names = (v: unknown): string[] => (Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string' && s.length <= 40).slice(0, 100) : []);
      proxy.legend = { tokenTypes: names(legend.tokenTypes), tokenModifiers: names(legend.tokenModifiers) };
    }
    const method = Object.entries(PROVIDER_REGISTRATIONS).find(([, k]) => k === kind)?.[0] as keyof PluginContext['languages'];
    const register = this.o.ctx.languages[method] as unknown as (s: string | string[], i: unknown) => Disposable;
    this.providers.get(providerId)?.dispose();
    this.providers.set(providerId, register(selector, proxy));
  }

  /** Mirrors `doc` into the worker if its version changed since the last send. */
  private syncDocument(doc: TextDocument): boolean {
    const text = doc.getText();
    if (text.length > MAX_SYNC_TEXT) return false;
    if (this.synced.get(doc.uri) === doc.version) return true;
    const first = !this.synced.has(doc.uri);
    this.synced.set(doc.uri, doc.version);
    this.peer?.notify(first ? 'doc.open' : 'doc.change', { uri: doc.uri, path: doc.path, languageId: doc.languageId, version: doc.version, text });
    return true;
  }

  private async callProvider(providerId: number, kind: ProviderKind, method: string, args: unknown[]): Promise<unknown> {
    const peer = this.peer;
    if (!peer || this.stopped) return null;
    const token = args[args.length - 1] as CancellationToken;
    const rest = args.slice(0, -1);
    let docRef: { uri: string; version: number } | null = null;
    let params = rest;
    if (takesDocument(method)) {
      const doc = rest[0] as TextDocument;
      if (!this.syncDocument(doc)) return null;
      docRef = { uri: doc.uri, version: doc.version };
      params = rest.slice(1);
    }
    try {
      const result = await peer.request('provider.call', { providerId, method, doc: docRef, args: params }, { timeoutMs: PROVIDER_TIMEOUT_MS[kind], token });
      this.consecutiveTimeouts = 0;
      // Stale-response dropping: the document moved on while the plugin was thinking.
      const current = docRef ? this.o.env.documents.get(docRef.uri)?.version : undefined;
      if (docRef && current !== undefined && current !== docRef.version) return null;
      return result;
    } catch (e) {
      if (e instanceof RpcCancelledError) return null;
      if (e instanceof RpcTimeoutError) {
        this.o.log.warn(`${kind} provider timed out (${PROVIDER_TIMEOUT_MS[kind]} ms)`);
        if (++this.consecutiveTimeouts >= MAX_HUNG_CALLS) this.o.onFault(new Error(`The plugin did not answer ${MAX_HUNG_CALLS} requests in a row and was stopped`), true);
        return null;
      }
      this.o.log.error(`${kind} provider failed: ${e instanceof Error ? e.message : String(e)}`);
      return null;
    }
  }

  private subscribeDocuments(): void {
    if (!this.o.granted.has('editor.language')) throw Object.assign(new Error('Document events need the "editor.language" permission'), { name: 'PermissionError' });
    if (this.documentsSubscribed) return;
    this.documentsSubscribed = true;
    const docs = this.o.env.documents;
    const send = (kind: 'doc.open' | 'doc.change', d: HostDocument): void => {
      const text = d.text();
      if (text.length > MAX_SYNC_TEXT) return;
      this.synced.set(d.uri, d.version);
      this.peer?.notify(kind, { uri: d.uri, path: d.path, languageId: d.languageId, version: d.version, text });
    };
    for (const d of docs.list()) send('doc.open', d);
    this.subscriptions.push(
      docs.onDidOpen((d) => send('doc.open', d)),
      docs.onDidChange((d) => send('doc.change', d)),
      docs.onDidClose((d) => {
        this.synced.delete(d.uri);
        this.peer?.notify('doc.close', { uri: d.uri });
      }),
      docs.onDidChangeActive((d) => this.peer?.notify('doc.active', { uri: d?.uri ?? null })),
    );
    this.peer?.notify('doc.active', { uri: docs.active()?.uri ?? null });
  }

}
