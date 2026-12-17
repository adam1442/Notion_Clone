import type * as M from 'monaco-editor';
import { CancellationTokenSource, debounce } from '@/core/async';
import { fromFileUri } from '@/platform/path';
import { getDiagnostics, setDiagnostics, subscribeDiagnostics, clearDiagnostics } from '../stores/diagnosticsStore';
import type { Diagnostic, DocumentDiagnosticReport, WorkspaceDiagnosticReport } from '../types';
import { guard, monacoUriOf, wireUri, fromLspRangeIn } from './convert';
import type { Adapter, AdapterContext } from './context';

const OWNER = 'lsp';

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
    tags: (d.tags ?? []).map((t) => (t === 1 ? monaco.MarkerTag.Unnecessary : monaco.MarkerTag.Deprecated)),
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
  const apply = (model: M.editor.ITextModel): void => monaco.editor.setModelMarkers(model, OWNER, getDiagnostics(wireUri(model)).map((d) => toMarker(monaco, model, d)));
  const offStore = subscribeDiagnostics('*', (uri) => {
    if (uri === null) return monaco.editor.getModels().forEach(apply);
    const m = monaco.editor.getModel(monacoUriOf(monaco, uri));
    if (m) apply(m);
  });
  const offPush = client.onDiagnostics.event((p) => setDiagnostics(p.uri, p.diagnostics, p.version));
  const offOpen = sync.onDidOpen.event(apply);
  const pull = client.supports('textDocument/diagnostic') ? new PullDiagnostics(ctx) : null;
  return {
    dispose() {
      offStore();
      offPush();
      offOpen();
      pull?.dispose();
      monaco.editor.getModels().forEach((m) => monaco.editor.setModelMarkers(m, OWNER, []));
      clearDiagnostics();
    },
  };
};

/** Pull model (Roslyn LS): request per open document after opens/changes (debounced) and on `workspace/diagnostic/refresh`. */
class PullDiagnostics {
  private readonly resultIds = new Map<string, string>();
  private readonly inflight = new Map<string, CancellationTokenSource>();
  private readonly offs: (() => void)[] = [];
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly workspaceRefresh = debounce(() => void this.pullWorkspace(), 1500);
  private disposed = false;

  constructor(private readonly ctx: AdapterContext) {
    const { client, sync } = ctx;
    this.offs.push(
      sync.onDidOpen.event((m) => this.schedule(m, 0)),
      sync.onDidChange.event((m) => this.schedule(m, 250)),
      sync.onDidClose.event((m) => {
        this.inflight.get(wireUri(m))?.cancel();
        this.resultIds.delete(wireUri(m));
      }),
      client.onRefresh.event((k) => {
        if (k !== 'diagnostic') return;
        sync.openModels().forEach((m) => this.schedule(m, 0, true));
        this.workspaceRefresh();
      }),
      client.onReady.event(() => {
        sync.openModels().forEach((m) => this.schedule(m, 0, true));
        this.workspaceRefresh();
      }),
    );
    sync.openModels().forEach((m) => this.schedule(m, 0));
  }

  dispose(): void {
    this.disposed = true;
    this.offs.forEach((o) => o());
    this.timers.forEach(clearTimeout);
    this.inflight.forEach((c) => c.cancel());
    this.workspaceRefresh.cancel?.();
  }

  private schedule(model: M.editor.ITextModel, ms: number, force = false): void {
    const uri = wireUri(model);
    const t = this.timers.get(uri);
    if (t) clearTimeout(t);
    this.timers.set(uri, setTimeout(() => void this.pull(model, force), ms));
  }

  private async pull(model: M.editor.ITextModel, force: boolean): Promise<void> {
    if (this.disposed || model.isDisposed()) return;
    const uri = wireUri(model);
    this.inflight.get(uri)?.cancel();
    const cts = new CancellationTokenSource();
    this.inflight.set(uri, cts);
    const id = this.ctx.client.options('textDocument/diagnostic', (c) => c.diagnosticProvider)?.identifier;
    const report = await guard(
      this.ctx.client.request<DocumentDiagnosticReport>('textDocument/diagnostic', { textDocument: { uri }, identifier: id, previousResultId: force ? undefined : this.resultIds.get(uri) }, cts.token),
      null,
      'textDocument/diagnostic',
    );
    if (this.inflight.get(uri) === cts) this.inflight.delete(uri);
    if (!report || this.disposed || cts.token.isCancellationRequested) return;
    this.consume(uri, report);
  }

  private consume(uri: string, report: DocumentDiagnosticReport): void {
    if (report.kind === 'unchanged') return void this.resultIds.set(uri, report.resultId);
    if (report.resultId) this.resultIds.set(uri, report.resultId);
    setDiagnostics(uri, report.items);
    for (const [u, r] of Object.entries(report.relatedDocuments ?? {})) this.consume(u, r);
  }

  private async pullWorkspace(): Promise<void> {
    const { client } = this.ctx;
    if (this.disposed || !client.supports('workspace/diagnostic') || this.ctx.settings().analysisScope !== 'fullSolution') return;
    const id = client.options('workspace/diagnostic', (c) => c.diagnosticProvider)?.identifier;
    // Streamed: servers that honour `partialResultToken` deliver file batches through `$/progress`, so Problems fills
    // up while a large solution is still being analysed; the final response carries whatever is left.
    const apply = (items: WorkspaceDiagnosticReport['items'] | undefined): void => {
      if (this.disposed) return;
      for (const it of items ?? []) {
        if (it.kind !== 'full') continue;
        try {
          fromFileUri(it.uri);
        } catch {
          continue;
        }
        setDiagnostics(it.uri, it.items ?? [], it.version ?? undefined);
      }
    };
    const res = await guard(
      client.requestPartial<WorkspaceDiagnosticReport, WorkspaceDiagnosticReport>('workspace/diagnostic', { identifier: id, previousResultIds: [] }, (chunk) => apply(chunk?.items), undefined, 180_000),
      null,
      'workspace/diagnostic',
    );
    apply(res?.items);
  }
}
