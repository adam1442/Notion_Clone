import { isDecompiledCachePath } from '@/features/decompile/virtualDocs';
import type * as M from 'monaco-editor';
import { Emitter } from '@/core/events';
import { createLogger } from '@/core/log';
import { docEvents } from '@/features/editor/service/documents';
import { modelPath, toLspRange, wireUri } from './adapters/convert';
import type { LspClient } from './LspClient';
import { textHash } from './textHash';

const log = createLogger('lsp.sync');
const MAX_INCREMENTAL = 64;

/**
 * LSP content changes for a Monaco change event. Monaco's `changes` are relative to the pre-event text and
 * non-overlapping; LSP applies them sequentially, so they are sent sorted by offset DESCENDING (later edits first never
 * shift earlier ones). Ties, flushes or huge lists fall back to the full text.
 */
export function contentChangesFor(model: M.editor.ITextModel, e: M.editor.IModelContentChangedEvent, syncKind: number): { range?: unknown; rangeLength?: number; text: string }[] {
  const sorted = e.changes.length > 1 ? [...e.changes].sort((a, b) => b.rangeOffset - a.rangeOffset) : e.changes;
  let tie = false;
  for (let i = 1; i < sorted.length; i++) if (sorted[i].rangeOffset === sorted[i - 1].rangeOffset) tie = true;
  if (syncKind !== 2 || e.isFlush || tie || sorted.length > MAX_INCREMENTAL) return [{ text: model.getValue() }];
  return sorted.map((c) => ({ range: toLspRange(c.range), rangeLength: c.rangeLength, text: c.text }));
}

/**
 * Keeps the server's view of open documents identical to the Monaco models.
 * Monaco's `changes` are relative to the pre-event text and non-overlapping; LSP applies them sequentially, so they are
 * sent sorted by offset DESCENDING (later edits first never shift earlier ones). Ties or huge lists fall back to full text.
 */
export class DocumentSync {
  readonly onDidOpen = new Emitter<M.editor.ITextModel>();
  readonly onDidClose = new Emitter<M.editor.ITextModel>();
  readonly onDidChange = new Emitter<M.editor.ITextModel>();
  private readonly open = new Map<string, { model: M.editor.ITextModel; sub: M.IDisposable }>();
  private subs: M.IDisposable[] = [];
  private offDirty: (() => void) | null = null;
  /** Dev validation: send a hash of the client text with every change so the demo server can assert equality. */
  readonly validate: boolean;

  constructor(
    private readonly monaco: typeof M,
    private readonly client: LspClient,
    private readonly languages: ReadonlySet<string>,
  ) {
    this.validate = client.profile.id === 'demo';
  }

  start(): void {
    const ed = this.monaco.editor;
    this.subs.push(
      ed.onDidCreateModel((m) => this.maybeOpen(m)),
      ed.onWillDisposeModel((m) => this.close(m)),
      ed.onDidChangeModelLanguage(({ model }) => (this.languages.has(model.getLanguageId()) ? this.maybeOpen(model) : this.close(model))),
    );
    this.offDirty = docEvents.dirtyChanged.event((doc) => {
      if (doc.model.isDisposed() || !this.open.has(wireUri(doc.model))) return;
      if (!doc.model.getAlternativeVersionId || doc.model.getAlternativeVersionId() !== doc.savedVersion) return;
      this.client.notify('textDocument/didSave', { textDocument: { uri: wireUri(doc.model) }, ...(this.client.wantsSaveText() ? { text: doc.model.getValue() } : {}) });
    });
    ed.getModels().forEach((m) => this.maybeOpen(m));
  }

  isOpen(model: M.editor.ITextModel): boolean {
    return this.open.has(wireUri(model));
  }
  openModels(): M.editor.ITextModel[] {
    return Array.from(this.open.values(), (o) => o.model);
  }

  dispose(): void {
    this.subs.forEach((s) => s.dispose());
    this.subs = [];
    this.offDirty?.();
    for (const { model, sub } of this.open.values()) {
      sub.dispose();
      this.onDidClose.fire(model);
    }
    this.open.clear();
  }

  private maybeOpen(model: M.editor.ITextModel): void {
    if (model.uri.scheme !== 'file' || !this.languages.has(model.getLanguageId())) return;
    if (isDecompiledCachePath(modelPath(model))) return;
    const uri = wireUri(model);
    if (this.open.has(uri)) return;
    this.client.notify('textDocument/didOpen', { textDocument: { uri, languageId: model.getLanguageId(), version: model.getVersionId(), text: model.getValue() } });
    const sub = model.onDidChangeContent((e) => this.change(model, uri, e));
    this.open.set(uri, { model, sub });
    log.debug('didOpen', modelPath(model));
    this.onDidOpen.fire(model);
  }

  private close(model: M.editor.ITextModel): void {
    const uri = wireUri(model);
    const o = this.open.get(uri);
    if (!o) return;
    o.sub.dispose();
    this.open.delete(uri);
    this.client.notify('textDocument/didClose', { textDocument: { uri } });
    this.onDidClose.fire(model);
  }

  private change(model: M.editor.ITextModel, uri: string, e: M.editor.IModelContentChangedEvent): void {
    const contentChanges = contentChangesFor(model, e, this.client.syncKind());
    const params: Record<string, unknown> = { textDocument: { uri, version: e.versionId }, contentChanges };
    if (this.validate) {
      const text = model.getValue();
      params.kekenikValidation = { length: text.length, hash: textHash(text) };
    }
    this.client.notify('textDocument/didChange', params);
    this.onDidChange.fire(model);
  }
}
