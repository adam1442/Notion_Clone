import type * as M from 'monaco-editor';
import { CancellationTokenSource, debounce } from '@/core/async';
import { fromFileUri } from '@/platform/path';
import { markerPipeline } from '@/features/diagnostics/markerPipeline';
import { sanitizeTags } from '@/features/diagnostics/types';
import { getDiagnostics, setDiagnostics, subscribeDiagnostics, clearDiagnostics } from '../stores/diagnosticsStore';
import type { Diagnostic, DocumentDiagnosticReport, WorkspaceDiagnosticReport } from '../types';
import { guard, modelPath, monacoUriOf, wireUri, fromLspRangeIn } from './convert';
import { filterDiagnostics, loadHealthChanged } from '../loadHealth';
import type { Adapter, AdapterContext } from './context';

const OWNER = 'lsp';

/** Foreign tag numbers are dropped (see `sanitizeTags`): they used to be mapped to Deprecated → strike-through on plain errors. */
export const markerTags = (tags: readonly number[] | undefined): M.MarkerTag[] => sanitizeTags(tags) as M.MarkerTag[];

export function toMarker(monaco: typeof M, model: M.editor.ITextModel, d: Diagnostic): M.editor.IMarkerData {
  const r = fromLspRangeIn(model, d.range);
  const sev = d.severity === 2 ? monaco.MarkerSeverity.Warning : d.severity === 3 ? monaco.MarkerSeverity.Info : d.severity === 4 ? monaco.MarkerSeverity.Hint : monaco.MarkerSeverity.Error;
  const href = d.codeDescription?.href;
  const code = d.code === undefined ? undefined : href ? { value: String(d.code), target: monaco.Uri.parse(href) } : String(d.code);
  return {
    severity: sev,
    message: typeof d.message === "string" ? d.message : d.message.value,
    source: d.source,
    code,
    ...r,
    tags: markerTags(d.tags),
    relatedInformation: d.relatedInformation?.map((ri) => {
      const rm = monaco.editor.getModel(monacoUriOf(monaco, ri.location.uri));
      const rr = rm ? fromLspRangeIn(rm, ri.location.range) : { startLineNumber: ri.location.range.start.line + 1, startColumn: ri.location.range.start.character + 1, endLineNumber: ri.location.range.end.line + 1, endColumn: ri.location.range.end.character + 1 };
      return { resource: monacoUriOf(monaco, ri.location.uri), message: ri.message, ...rr };
    }),
  };
}

/** Push diagnostics → store → Monaco markers; pull diagnostics (textDocument/diagnostic, workspace/diagnostic) → store. */
export const diagnosticsAdapter: Adapter = (ctx) => {
  const { monaco, client, sync } = ctx;
  const apply = (model: M.editor.ITextModel): void => {
    // Files of a project the server could not load (missing NuGet package …) get ONE hint instead of a flood of cascading errors.
    const diags = filterDiagnostics(modelPath(model), getDiagnostics(wireUri(model)));
    markerPipeline.publish(OWNER, model, diags.map((d) => toMarker(monaco, model, d)), diags as Diagnostic[]);
  };
  const offHealth = loadHealthChanged.event(() => monaco.editor.getModels().forEach(apply));
  const offStore = subscribeDiagnostics('*', (uri) => {
    if (uri === null) return monaco.editor.getModels().forEach(apply);
    const m = monaco.editor.getModel(monacoUriOf(monaco, uri));
    if (m) apply(m);
  });
  const offPush = client.onDiagnostics.event((p) => setDiagnostics(p.uri, p.diagnostics, p.version));
  const offOpen = sync.onDidOpen.event(apply);
  // Always created: Roslyn registers its pull providers dynamically (after `initialized`), so support is checked per pull.
  const pull = new PullDiagnostics(ctx);
  return {
    dispose() {
      offStore();
      offHealth();
      offPush();
      offOpen();
      pull.dispose();
      monaco.editor.getModels().forEach((m) => markerPipeline.clearOwner(OWNER, m));
      clearDiagnostics();
    },
  };
};

/**
 * Pull model (Roslyn LS). Roslyn registers one `textDocument/diagnostic` provider per *identifier* (syntax,
 * DocumentCompilerSemantic, DocumentAnalyzerSyntax, …); each must be requested separately and the results are merged
 * per document. Requests run after opens/changes (debounced), on `workspace/diagnostic/refresh`, when the server becomes
 * ready and whenever a new provider is registered.
 */
class PullDiagnostics {
  private readonly resultIds = new Map<string, string>();
  private readonly parts = new Map<string, Map<string, Diagnostic[]>>();
  private readonly inflight = new Map<string, CancellationTokenSource>();
  private readonly offs: (() => void)[] = [];
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly workspaceRefresh = debounce(() => void this.pullWorkspace(), 1500);
  private readonly repullAll = debounce(() => this.ctx.sync.openModels().forEach((m) => this.schedule(m, 0, true)), 300);
  private disposed = false;

  constructor(private readonly ctx: AdapterContext) {
    const { client, sync } = ctx;
    this.offs.push(
      sync.onDidOpen.event((m) => this.schedule(m, 0)),
      sync.onDidChange.event((m) => this.schedule(m, 250)),
      sync.onDidClose.event((m) => {
        const uri = wireUri(m);
        this.inflight.get(uri)?.cancel();
        this.inflight.delete(uri);
        const timer = this.timers.get(uri);
        if (timer) clearTimeout(timer);
        this.timers.delete(uri);
        this.parts.delete(uri);
        for (const k of [...this.resultIds.keys()]) if (k.startsWith(`${uri}|`)) this.resultIds.delete(k);
      }),
      client.onRefresh.event((k) => {
        if (k !== 'diagnostic') return;
        this.repullAll();
        this.workspaceRefresh();
      }),
      client.onReady.event(() => {
        this.repullAll();
        this.workspaceRefresh();
      }),
      client.onCapabilitiesChanged.event(() => this.repullAll()),
    );
    sync.openModels().forEach((m) => this.schedule(m, 0));
  }

  dispose(): void {
    this.disposed = true;
    this.offs.forEach((o) => o());
    this.timers.forEach(clearTimeout);
    this.inflight.forEach((c) => c.cancel());
    this.workspaceRefresh.cancel?.();
    this.repullAll.cancel?.();
  }

  private schedule(model: M.editor.ITextModel, ms: number, force = false): void {
    const uri = wireUri(model);
    const t = this.timers.get(uri);
    if (t) clearTimeout(t);
    this.timers.set(uri, setTimeout(() => void this.pull(model, force), ms));
  }

  private async pull(model: M.editor.ITextModel, force: boolean): Promise<void> {
    if (this.disposed || model.isDisposed() || !this.ctx.languages.includes(model.getLanguageId())) return;
    const sources = this.ctx.client.diagnosticSources().filter((s) => !SKIP_DOCUMENT_SOURCES.has(s.identifier ?? ''));
    if (sources.length === 0) return;
    const uri = wireUri(model);
    this.inflight.get(uri)?.cancel();
    const cts = new CancellationTokenSource();
    this.inflight.set(uri, cts);
    await Promise.all(
      sources.map(async (src) => {
        const key = `${uri}|${src.identifier ?? ''}`;
        const report = await guard(
          this.ctx.client.request<DocumentDiagnosticReport>('textDocument/diagnostic', { textDocument: { uri }, identifier: src.identifier, previousResultId: force ? undefined : this.resultIds.get(key) }, cts.token),
          null,
          'textDocument/diagnostic',
        );
        if (!report || this.disposed || cts.token.isCancellationRequested) return;
        this.consume(uri, src.identifier ?? '', report);
      }),
    );
    if (this.inflight.get(uri) === cts) this.inflight.delete(uri);
  }

  private consume(uri: string, identifier: string, report: DocumentDiagnosticReport): void {
    const key = `${uri}|${identifier}`;
    if (report.kind === 'unchanged') return void this.resultIds.set(key, report.resultId);
    if (report.resultId) this.resultIds.set(key, report.resultId);
    this.store(uri, identifier, report.items);
    for (const [u, r] of Object.entries(report.relatedDocuments ?? {})) this.consume(u, identifier, r);
  }

  /** Records one source's items for a document and publishes the merged list of all sources. */
  private store(uri: string, identifier: string, items: Diagnostic[]): void {
    let per = this.parts.get(uri);
    if (!per) this.parts.set(uri, (per = new Map()));
    per.set(identifier, items);
    setDiagnostics(uri, [...per.values()].flat());
  }

  private async pullWorkspace(): Promise<void> {
    const { client } = this.ctx;
    if (this.disposed || this.ctx.settings().analysisScope !== 'fullSolution') return;
    const sources = client.diagnosticSources().filter((s) => s.workspace);
    // Streamed: servers that honour `partialResultToken` deliver file batches through `$/progress`, so Problems fills
    // up while a large solution is still being analysed; the final response carries whatever is left.
    for (const src of sources) {
      const id = src.identifier ?? '';
      const apply = (items: WorkspaceDiagnosticReport['items'] | undefined): void => {
        if (this.disposed) return;
        for (const it of items ?? []) {
          if (it.kind !== 'full') continue;
          try {
            fromFileUri(it.uri);
          } catch {
            continue;
          }
          this.store(it.uri, id, it.items ?? []);
        }
      };
      const res = await guard(
        client.requestPartial<WorkspaceDiagnosticReport, WorkspaceDiagnosticReport>('workspace/diagnostic', { identifier: src.identifier, previousResultIds: [] }, (chunk) => apply(chunk?.items), undefined, 180_000),
        null,
        'workspace/diagnostic',
      );
      apply(res?.items);
    }
  }
}

/** Sources that are not about C# source code (edit-and-continue, hot reload, XAML, task list). */
const SKIP_DOCUMENT_SOURCES = new Set(['enc', 'HotReloadDiagnostics', 'XamlDiagnostics', 'WorkspaceDocumentsAndProject', 'TaskList']);
