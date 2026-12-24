import type { CancellationToken } from '@/core/async';
import { Emitter } from '@/core/events';
import { createLogger } from '@/core/log';
import { fromFileUri, toFileUri } from '@/platform/path';
import type { LspTransport } from '@/platform/types';
import { notify } from '@/state/notifications.store';
import { listDocs } from '@/features/editor/service/documents';
import { EditorService } from '@/features/editor/service/EditorService';
import { applyWorkspaceEdit } from './applyWorkspaceEdit';
import { buildClientCapabilities } from './clientCapabilities';
import type { ProfileContext, ServerProfile } from './profiles/types';
import { JsonRpcConnection, RpcError, ErrorCodes, isCancellation } from './rpc/jsonrpc';
import { countResult, featureOf, recordConfig, recordRequest, summarizeParams } from './featureTelemetry';
import { getLspSettings } from './settings';
import { lspLogStore } from './stores/logStore';
import { observeLspLog, resetLoadHealth } from './loadHealth';
import type { Diagnostic, Registration, ServerCapabilities, WorkspaceEdit } from './types';

const log = createLogger('lsp.client');

export interface ProgressItem {
  token: string | number;
  title: string;
  message?: string;
  percentage?: number;
}
export type RefreshKind = 'semanticTokens' | 'inlayHint' | 'diagnostic' | 'codeLens';

/** Roslyn reports this even for solutions without Razor. Exact text only, after its `[request context]` prefixes. */
function isUnusedRazorNoise(message: string): boolean {
  return message.replace(/^(\s*\[[^\]]*\])+/, '').trim() === 'RazorDynamicFileInfoProvider not initialized' && !listDocs().some((d) => d.model.getLanguageId() === 'razor');
}

/** method → does the static capability object claim support? */
const STATIC: Record<string, (c: ServerCapabilities) => unknown> = {
  'textDocument/completion': (c) => c.completionProvider,
  'completionItem/resolve': (c) => c.completionProvider?.resolveProvider,
  'textDocument/hover': (c) => c.hoverProvider,
  'textDocument/signatureHelp': (c) => c.signatureHelpProvider,
  'textDocument/declaration': (c) => c.declarationProvider,
  'textDocument/definition': (c) => c.definitionProvider,
  'textDocument/typeDefinition': (c) => c.typeDefinitionProvider,
  'textDocument/implementation': (c) => c.implementationProvider,
  'textDocument/references': (c) => c.referencesProvider,
  'textDocument/documentHighlight': (c) => c.documentHighlightProvider,
  'textDocument/documentSymbol': (c) => c.documentSymbolProvider,
  'textDocument/codeAction': (c) => c.codeActionProvider,
  'codeAction/resolve': (c) => typeof c.codeActionProvider === 'object' && c.codeActionProvider.resolveProvider,
  'textDocument/codeLens': (c) => c.codeLensProvider,
  'textDocument/documentLink': (c) => c.documentLinkProvider,
  'textDocument/formatting': (c) => c.documentFormattingProvider,
  'textDocument/rangeFormatting': (c) => c.documentRangeFormattingProvider,
  'textDocument/onTypeFormatting': (c) => c.documentOnTypeFormattingProvider,
  'textDocument/rename': (c) => c.renameProvider,
  'textDocument/prepareRename': (c) => typeof c.renameProvider === 'object' && c.renameProvider.prepareProvider,
  'textDocument/foldingRange': (c) => c.foldingRangeProvider,
  'textDocument/selectionRange': (c) => c.selectionRangeProvider,
  'textDocument/linkedEditingRange': (c) => c.linkedEditingRangeProvider,
  'workspace/symbol': (c) => c.workspaceSymbolProvider,
  'workspace/executeCommand': (c) => c.executeCommandProvider,
  'textDocument/semanticTokens/full': (c) => c.semanticTokensProvider?.full,
  'textDocument/semanticTokens/full/delta': (c) => { const f = c.semanticTokensProvider?.full; return typeof f === 'object' && f.delta; },
  'textDocument/semanticTokens/range': (c) => c.semanticTokensProvider?.range,
  'textDocument/inlayHint': (c) => c.inlayHintProvider,
  'inlayHint/resolve': (c) => typeof c.inlayHintProvider === 'object' && c.inlayHintProvider.resolveProvider,
  'textDocument/diagnostic': (c) => c.diagnosticProvider,
  'workspace/diagnostic': (c) => c.diagnosticProvider?.workspaceDiagnostics,
  'textDocument/prepareCallHierarchy': (c) => c.callHierarchyProvider,
  'textDocument/prepareTypeHierarchy': (c) => c.typeHierarchyProvider,
};
const DYNAMIC_ALIAS: Record<string, string> = {
  'completionItem/resolve': 'textDocument/completion',
  'codeAction/resolve': 'textDocument/codeAction',
  'inlayHint/resolve': 'textDocument/inlayHint',
  'textDocument/prepareRename': 'textDocument/rename',
};

/** Standards-compliant LSP client: lifecycle, server→client requests, dynamic capabilities, progress. */
export class LspClient {
  readonly conn: JsonRpcConnection;
  capabilities: ServerCapabilities = {};
  serverInfo?: { name: string; version?: string };
  readonly onDiagnostics = new Emitter<{ uri: string; version?: number; diagnostics: Diagnostic[] }>();
  readonly onRefresh = new Emitter<RefreshKind>();
  readonly onProgress = new Emitter<ProgressItem[]>();
  readonly onCapabilitiesChanged = new Emitter<void>();
  readonly onReady = new Emitter<void>();
  readonly progress = new Map<string | number, ProgressItem>();
  private readonly registrations = new Map<string, Registration>();
  private ready = false;
  private closed = false;
  /** Document requests are held until the manager has sent `didOpen` (see `releaseDocumentRequests`). */
  private holdDocuments: boolean;
  private readonly held = new Set<(err?: RpcError) => void>();
  /** Last sign that the server is still working (log / progress); drives the ready fallback. */
  lastActivity = Date.now();
  /** `partialResultToken` → handler for `$/progress` chunks of an in-flight request. */
  private readonly partials = new Map<string | number, (value: unknown) => void>();
  private partialSeq = 0;

  constructor(
    readonly transport: LspTransport,
    readonly profile: ServerProfile,
    readonly ctx: ProfileContext,
  ) {
    this.conn = new JsonRpcConnection(transport);
    this.holdDocuments = profile.readySignal === 'projectInitializationComplete';
    resetLoadHealth();
    this.installHandlers();
    profile.registerHandlers?.(this, ctx);
  }

  // ---------- public API ----------
  request<R>(method: string, params: unknown, token?: CancellationToken, timeoutMs?: number): Promise<R> {
    const gate = this.documentGate(method, token);
    return gate ? gate.then(() => this.send<R>(method, params, token, timeoutMs)) : this.send<R>(method, params, token, timeoutMs);
  }
  private send<R>(method: string, params: unknown, token?: CancellationToken, timeoutMs?: number): Promise<R> {
    const feature = featureOf(method);
    if (!feature) return this.conn.sendRequest<R>(method, params, token, timeoutMs);
    const t0 = performance.now();
    const summary = summarizeParams(params);
    const record = (count: number | null, extra?: { error?: string; cancelled?: boolean }): void =>
      recordRequest(feature, { t: Date.now(), method, params: summary, ms: Math.round(performance.now() - t0), count, ...extra });
    return this.conn.sendRequest<R>(method, params, token, timeoutMs).then(
      (res) => {
        record(countResult(res));
        return res;
      },
      (err: unknown) => {
        record(null, isCancellation(err) ? { cancelled: true } : { error: err instanceof Error ? err.message : String(err) });
        throw err;
      },
    );
  }
  /** `null` when `method` may be sent now; otherwise resolves once the documents are open on the server. */
  private documentGate(method: string, token?: CancellationToken): Promise<void> | null {
    if (!this.holdDocuments || this.closed || !(method.startsWith('textDocument/') || method === 'workspace/diagnostic')) return null;
    return new Promise<void>((resolve, reject) => {
      let off: (() => void) | undefined;
      const settle = (err?: RpcError): void => {
        if (!this.held.delete(settle)) return;
        off?.();
        if (err) reject(err);
        else resolve();
      };
      this.held.add(settle);
      off = token?.onCancellationRequested(() => settle(new RpcError(ErrorCodes.RequestCancelled, 'Cancelled')));
    });
  }
  /** False while document requests are still being held for the server's ready signal. */
  get documentsReady(): boolean {
    return !this.holdDocuments;
  }
  /** Call after the open documents were sent to the server. */
  releaseDocumentRequests(): void {
    this.holdDocuments = false;
    for (const settle of Array.from(this.held)) settle();
  }
  /** Runs `cb` once the server is ready (immediately if it already is). */
  whenReady(cb: () => void): void {
    if (this.ready) cb();
    else this.onReady.event(cb);
  }
  /** True when the *static* initialize result claims support for `method` (diagnostics view). */
  hasStatic(method: string): boolean {
    const pick = STATIC[method];
    return pick ? !!pick(this.capabilities) : false;
  }
  /** Dynamic registrations currently active (diagnostics view). */
  dynamicRegistrations(): Registration[] {
    return Array.from(this.registrations.values());
  }
  /** Profile context with the settings read NOW (the launch-time snapshot in `ctx` is stale after a settings change). */
  liveCtx(): ProfileContext {
    const base = this.ctx.settings;
    return { ...this.ctx, settings: { ...getLspSettings(), roslynPath: base.roslynPath, csharpLsPath: base.csharpLsPath, dotnetPath: base.dotnetPath } };
  }
  /**
   * Request whose result may stream: the server reports chunks through `$/progress` with our `partialResultToken`
   * (workspace/diagnostic, references, symbols, …). `onPartial` runs for each chunk; the final result is returned as usual.
   */
  async requestPartial<R, P>(method: string, params: object, onPartial: (chunk: P) => void, token?: CancellationToken, timeoutMs?: number): Promise<R> {
    const partialResultToken = `kk-partial-${++this.partialSeq}`;
    this.partials.set(partialResultToken, (v) => {
      try {
        onPartial(v as P);
      } catch (err) {
        log.warn(`partial result handler for ${method} failed`, err);
      }
    });
    try {
      const gate = this.documentGate(method, token);
      if (gate) await gate;
      return await this.conn.sendRequest<R>(method, { ...params, partialResultToken }, token, timeoutMs);
    } finally {
      this.partials.delete(partialResultToken);
    }
  }
  notify(method: string, params?: unknown): void {
    this.conn.sendNotification(method, params);
  }
  onNotification<P>(method: string, h: (p: P) => void): void {
    this.conn.onNotification(method, h);
  }
  onRequest<P, R>(method: string, h: (p: P, t: CancellationToken) => R | Promise<R>): void {
    this.conn.onRequest(method, h);
  }

  get isReady(): boolean {
    return this.ready;
  }
  signalReady(): void {
    if (this.ready) return;
    this.ready = true;
    this.onReady.fire();
    // Requests sent while the solution was still loading may have been answered empty (or never): ask the editors to re-request.
    for (const k of ['semanticTokens', 'inlayHint', 'codeLens', 'diagnostic'] as const) this.onRefresh.fire(k);
  }

  /** Static capability OR a dynamic registration for `method`. */
  supports(method: string): boolean {
    const dyn = DYNAMIC_ALIAS[method] ?? method;
    for (const r of this.registrations.values()) if (r.method === dyn || method.startsWith(`${r.method}/`)) return true;
    const pick = STATIC[method];
    return pick ? !!pick(this.capabilities) : false;
  }

  /** Every pull-diagnostic provider: the static one plus all dynamic registrations (Roslyn registers one per identifier). */
  diagnosticSources(): { identifier?: string; workspace: boolean }[] {
    type Opts = { identifier?: string; workspaceDiagnostics?: boolean };
    const out = new Map<string, { identifier?: string; workspace: boolean }>();
    const add = (o: Opts | undefined | null | boolean): void => {
      const opts: Opts = typeof o === 'object' && o ? o : {};
      const key = opts.identifier ?? '';
      const prev = out.get(key);
      out.set(key, { identifier: opts.identifier, workspace: !!opts.workspaceDiagnostics || !!prev?.workspace });
    };
    const stat = (this.capabilities as { diagnosticProvider?: Opts }).diagnosticProvider;
    if (stat) add(stat);
    for (const r of this.registrations.values()) if (r.method === 'textDocument/diagnostic') add(r.registerOptions as Opts | undefined);
    return [...out.values()];
  }

  /** Dynamic registration options win over the static capability. */
  options<T>(method: string, fromStatic: (c: ServerCapabilities) => T | undefined): T | undefined {
    const dyn = DYNAMIC_ALIAS[method] ?? method;
    for (const r of this.registrations.values()) if (r.method === dyn && r.registerOptions) return r.registerOptions as T;
    return fromStatic(this.capabilities);
  }

  syncKind(): number {
    const s = this.capabilities.textDocumentSync;
    return typeof s === 'number' ? s : (s?.change ?? 1);
  }
  wantsSaveText(): boolean {
    const s = this.capabilities.textDocumentSync;
    return typeof s === 'object' && typeof s.save === 'object' ? !!s.save.includeText : false;
  }
  progressSummary(): string | undefined {
    const items = Array.from(this.progress.values());
    const it = items[items.length - 1];
    if (!it) return undefined;
    return `${it.title}${it.message ? `: ${it.message}` : ''}${it.percentage !== undefined ? ` (${it.percentage}%)` : ''}`;
  }

  async initialize(): Promise<void> {
    const ws = this.ctx.workspace;
    const rootUri = toFileUri(ws.root);
    const res = await this.conn.sendRequest<{ capabilities: ServerCapabilities; serverInfo?: { name: string; version?: string } }>(
      'initialize',
      {
        processId: null,
        clientInfo: { name: 'Kekenik Code', version: '0.3.0' },
        locale: 'en',
        rootPath: null,
        rootUri,
        capabilities: buildClientCapabilities(this.profile.semanticTokenTypes),
        initializationOptions: this.profile.initializationOptions(this.ctx),
        trace: 'off',
        workspaceFolders: [{ uri: rootUri, name: ws.name || 'workspace' }],
      },
      undefined,
      120_000,
    );
    this.capabilities = res.capabilities ?? {};
    this.serverInfo = res.serverInfo;
    this.notify('initialized', {});
  }

  /** `shutdown` + `exit`; the caller stops the transport afterwards. */
  async shutdown(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    try {
      await this.conn.sendRequest('shutdown', null, undefined, 4000);
      this.notify('exit');
    } catch (e) {
      log.debug('shutdown failed', e);
    } finally {
      this.dispose();
    }
  }
  dispose(): void {
    this.closed = true;
    for (const settle of Array.from(this.held)) settle(new RpcError(ErrorCodes.RequestCancelled, 'Language server stopped'));
    this.conn.dispose('Language server stopped');
    [this.onDiagnostics, this.onRefresh, this.onProgress, this.onCapabilitiesChanged, this.onReady].forEach((e) => e.dispose());
  }

  // ---------- server → client ----------
  private installHandlers(): void {
    const c = this.conn;
    c.onRequest('window/workDoneProgress/create', () => null);
    c.onRequest<{ registrations: Registration[] }, null>('client/registerCapability', (p) => {
      for (const r of p.registrations ?? []) this.registrations.set(r.id, r);
      this.onCapabilitiesChanged.fire();
      return null;
    });
    c.onRequest<{ unregisterations: { id: string }[] }, null>('client/unregisterCapability', (p) => {
      for (const r of p.unregisterations ?? []) this.registrations.delete(r.id);
      this.onCapabilitiesChanged.fire();
      return null;
    });
    c.onRequest<{ items: { section?: string }[] }, unknown[]>('workspace/configuration', (p) => {
      const live = this.liveCtx();
      return (p.items ?? []).map((i) => {
        const section = i.section ?? '';
        const v = this.profile.settings(section, live);
        recordConfig(section, v, v !== null && v !== undefined);
        return v ?? null;
      });
    });
    c.onRequest('workspace/workspaceFolders', () => [{ uri: toFileUri(this.ctx.workspace.root), name: this.ctx.workspace.name || 'workspace' }]);
    c.onRequest<{ label?: string; edit: WorkspaceEdit }, { applied: boolean; failureReason?: string }>('workspace/applyEdit', async (p) => {
      const r = await applyWorkspaceEdit(p.edit, { label: p.label });
      return { applied: r.applied, failureReason: r.failureReason };
    });
    const refresh = (kind: RefreshKind) => (): null => {
      this.onRefresh.fire(kind);
      return null;
    };
    c.onRequest('workspace/semanticTokens/refresh', refresh('semanticTokens'));
    c.onRequest('workspace/inlayHint/refresh', refresh('inlayHint'));
    c.onRequest('workspace/diagnostic/refresh', refresh('diagnostic'));
    c.onRequest('workspace/codeLens/refresh', refresh('codeLens'));
    c.onRequest<{ type: number; message: string; actions?: { title: string }[] }, { title: string } | null>('window/showMessageRequest', (p) =>
      new Promise((resolve) => {
        const kind = p.type === 1 ? 'error' : p.type === 2 ? 'warning' : 'info';
        const t = setTimeout(() => resolve(null), 20_000);
        notify({
          kind, title: p.message, timeoutMs: 20_000,
          actions: (p.actions ?? []).map((a) => ({ label: a.title, run: () => { clearTimeout(t); resolve(a); } })),
        });
      }),
    );
    c.onRequest<{ uri: string; selection?: { start: { line: number; character: number } } }, { success: boolean }>('window/showDocument', async (p) => {
      try {
        await EditorService.openFile(fromFileUri(p.uri), { line: (p.selection?.start.line ?? 0) + 1, column: (p.selection?.start.character ?? 0) + 1 });
        return { success: true };
      } catch {
        return { success: false };
      }
    });
    c.onNotification<{ type: number; message: string }>('window/showMessage', (p) => {
      lspLogStore.append('info', `[showMessage] ${p.message}`);
      if (p.type <= 3) notify({ kind: p.type === 1 ? 'error' : p.type === 2 ? 'warning' : 'info', title: this.profile.displayName, message: p.message, timeoutMs: p.type === 1 ? 8000 : 5000 });
    });
    c.onNotification<{ type: number; message: string }>('window/logMessage', (p) => {
      this.lastActivity = Date.now();
      const level = isUnusedRazorNoise(p.message) ? 'log' : p.type === 1 ? 'error' : p.type === 2 ? 'warn' : p.type === 3 ? 'info' : 'log';
      lspLogStore.append(level, p.message);
      if (p.type <= 3) observeLspLog(p.message);
    });
    c.onNotification<{ uri: string; version?: number; diagnostics: Diagnostic[] }>('textDocument/publishDiagnostics', (p) => this.onDiagnostics.fire(p));
    c.onNotification<{ token: string | number; value: unknown }>('$/progress', (p) => {
      this.lastActivity = Date.now();
      const partial = this.partials.get(p.token);
      if (partial) partial(p.value);
      else this.handleProgress(p);
    });
    c.onNotification('telemetry/event', () => undefined);
    c.onNotification('$/logTrace', () => undefined);
    c.onNotification('$/setTrace', () => undefined);
    c.onUnhandledNotification.event((n) => lspLogStore.append('trace', `unhandled notification ${n.method}`));
    // Anything else is answered with MethodNotFound by the connection.
  }

  private handleProgress(p: { token: string | number; value: unknown }): void {
    const v = p.value as { kind?: string; title?: string; message?: string; percentage?: number } | null | undefined;
    if (!v) return;
    if (v.kind === 'begin') this.progress.set(p.token, { token: p.token, title: v.title ?? 'Working', message: v.message, percentage: v.percentage });
    else if (v.kind === 'report') {
      const cur = this.progress.get(p.token);
      if (cur) this.progress.set(p.token, { ...cur, message: v.message ?? cur.message, percentage: v.percentage ?? cur.percentage });
    } else if (v.kind === 'end') this.progress.delete(p.token);
    this.onProgress.fire(Array.from(this.progress.values()));
  }
}
