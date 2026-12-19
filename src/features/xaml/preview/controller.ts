import type * as M from 'monaco-editor';
import { platform } from '@/app/services';
import { debounce, type Debounced } from '@/core/async';
import { markerPipeline } from '@/features/diagnostics/markerPipeline';
import { docEvents, docKey, getDocState, type Doc } from '@/features/editor/service/documents';
import { EditorService } from '@/features/editor/service/EditorService';
import { getMonaco } from '@/features/editor/monaco/loader';
import { isPowerSave } from '@/features/resources/powerSave';
import { notify } from '@/state/notifications.store';
import { parseXaml } from '../parser/parse';
import { elementAt, findAttribute } from '../parser/queries';
import { fkey } from '../project/resources/resourceIndex';
import { usePreviewBridge } from './bridge';
import { previewHost } from './hostClient';
import { usePreviewHost } from './hostStore';
import type { RenderResult } from './protocol';
import { buildRequest, type BuiltRequest } from './requestBuilder';
import { pvDebounce, pvEnabled, pvRefresh, type RefreshMode } from './settings';
import { buildIndex, initPreviewFromSettings, patchPreview, uidAtPoint, uidAtPosition, usePreview, type PreviewState } from './store';

export const OWNER = 'xaml-preview';
export type RefreshReason = 'manual' | 'save' | 'type' | 'open' | 'dependency' | 'restart' | 'settings';
const TEXT_ATTRS = ['Text', 'Content', 'Header', 'Title', 'Watermark', 'ToolTip'];
export const isXamlPath = (p: string | null | undefined): p is string => !!p && /\.xaml$/i.test(p);

function b64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function hasDocSize(text: string): boolean {
  const root = parseXaml(text, 0).root;
  if (!root) return false;
  const has = (n: string): boolean => !!findAttribute(root, n)?.value;
  return (has('Width') && has('Height')) || (has('d:DesignWidth') && has('d:DesignHeight'));
}

function sizeFor(text: string, s: PreviewState): { width?: number; height?: number } {
  const fit = (w: number, h: number): { width: number; height: number } => (s.landscape ? { width: Math.max(w, h), height: Math.min(w, h) } : { width: Math.min(w, h), height: Math.max(w, h) });
  if (s.sizeMode === 'content') return {};
  if (s.sizeMode === 'custom') return fit(s.customW, s.customH);
  if (s.sizeMode === 'doc' && hasDocSize(text)) return {};
  return fit(s.presetW, s.presetH);
}

/**
 * Orchestrates the preview. It only runs while at least one preview view (tool window or split pane) is mounted — hiding the last view
 * unsubscribes everything, drops pending timers and lets the host idle out.
 */
class PreviewController {
  private views = 0;
  private offs: (() => void)[] = [];
  private caretOff: (() => void) | null = null;
  private seq = 0;
  private target: string | null = null;
  private deps = new Set<string>();
  private suppressCaretUntil = 0;
  private typeTimer: ReturnType<typeof setTimeout> | null = null;
  private lastBuilt: BuiltRequest | null = null;
  private readonly caretSync: Debounced<[number, number]> = debounce((line: number, col: number) => this.applyCaret(line, col), 100);

  attachView(): () => void {
    if (++this.views === 1) this.start();
    let done = false;
    return () => {
      if (done) return;
      done = true;
      if (--this.views === 0) this.stop();
    };
  }

  private start(): void {
    initPreviewFromSettings();
    previewHost.setVisible(true);
    this.offs = [
      EditorService.onDidChangeActive(() => this.onActive()),
      docEvents.contentChanged.event((d) => this.onContent(d)),
      docEvents.dirtyChanged.event((d) => this.onDirty(d)),
      previewHost.onRestarted(() => void this.refresh('restart')),
      usePreviewBridge.subscribe((s) => this.onStructureHover(s.hover)),
    ];
    this.onActive(true);
  }

  private stop(): void {
    this.offs.forEach((o) => o());
    this.offs = [];
    this.caretOff?.();
    this.caretOff = null;
    this.caretSync.cancel();
    if (this.typeTimer) clearTimeout(this.typeTimer);
    this.typeTimer = null;
    this.seq++; // drop in-flight results
    this.clearMarkers();
    patchPreview({ hoverUid: null, outlineUid: null });
    previewHost.setVisible(false);
  }

  /** Effective refresh mode: typing mode is not allowed in Power Save or for large files. */
  effectiveMode(): RefreshMode {
    const m = pvRefresh();
    if (m !== 'onTypeDebounced') return m;
    const large = this.target ? getDocState(this.target)?.large : undefined;
    return isPowerSave() || (large && large !== 'normal') ? 'onSave' : m;
  }

  private onActive(force = false): void {
    const p = EditorService.activePath;
    if (isXamlPath(p) && (force || docKey(p) !== (this.target ? docKey(this.target) : ''))) this.setTarget(p);
    else if (isXamlPath(p)) this.bindCaret();
    else if (!this.target) patchPreview({ status: 'idle', path: null });
  }

  setTarget(path: string): void {
    if (this.target && docKey(this.target) !== docKey(path)) this.clearMarkers();
    const changed = !this.target || docKey(this.target) !== docKey(path);
    this.target = path;
    if (changed) {
      const old = usePreview.getState().image;
      patchPreview({ path, status: 'rendering', image: null, index: null, elements: [], error: null, warnings: [], stale: false, hoverUid: null, caretUid: null, selectedUid: null, notice: null });
      if (old) setTimeout(() => URL.revokeObjectURL(old.url), 500);
    }
    this.bindCaret();
    void this.refresh('open');
  }

  private bindCaret(): void {
    this.caretOff?.();
    this.caretOff = null;
    const ed = EditorService.activeEditor;
    const p = this.target;
    if (!ed || !p || !ed.getModel() || docKey(EditorService.activePath ?? '') !== docKey(p)) return;
    const d = ed.onDidChangeCursorPosition((e) => this.caretSync(e.position.lineNumber, e.position.column));
    this.caretOff = () => d.dispose();
    const pos = ed.getPosition();
    if (pos) this.applyCaret(pos.lineNumber, pos.column);
  }

  private applyCaret(line: number, col: number): void {
    if (Date.now() < this.suppressCaretUntil) return;
    const uid = uidAtPosition(usePreview.getState().index, line, col);
    if (uid !== usePreview.getState().caretUid) patchPreview({ caretUid: uid });
  }

  private onStructureHover(h: { path: string; line: number; col: number } | null): void {
    if (!h || !this.target || docKey(h.path) !== docKey(this.target)) return void (usePreview.getState().outlineUid && patchPreview({ outlineUid: null }));
    patchPreview({ outlineUid: uidAtPosition(usePreview.getState().index, h.line, h.col) });
  }

  private onContent(d: Doc): void {
    if (!this.target || docKey(d.path) !== docKey(this.target)) return;
    if (!usePreview.getState().stale) patchPreview({ stale: true });
    if (this.effectiveMode() !== 'onTypeDebounced') return;
    if (this.typeTimer) clearTimeout(this.typeTimer);
    this.typeTimer = setTimeout(() => void this.refresh('type'), pvDebounce());
  }

  private onDirty(d: Doc): void {
    if (getDocState(d.path)?.dirty !== false || !pvEnabled()) return; // only the “saved” transition
    if (this.effectiveMode() === 'manual' && this.target && docKey(d.path) === docKey(this.target)) return;
    if (this.target && docKey(d.path) === docKey(this.target)) void this.refresh('save');
    else if (this.deps.has(fkey(d.path))) void this.refresh('dependency');
  }

  private clearMarkers(): void {
    const monaco = getMonaco();
    const m = this.target ? EditorService.getDocument(this.target)?.model : undefined;
    if (monaco && m && !m.isDisposed()) markerPipeline.publish(OWNER, m, []);
  }

  private publishError(model: M.editor.ITextModel, kind: string, message: string, line?: number, col?: number): void {
    const monaco = getMonaco();
    if (!monaco) return;
    const l = Math.min(Math.max(1, line ?? 1), model.getLineCount());
    const c = Math.min(Math.max(1, col ?? 1), model.getLineMaxColumn(l));
    const w = model.getWordAtPosition({ lineNumber: l, column: c });
    const endCol = Math.max(c + 1, Math.min(model.getLineMaxColumn(l), w?.endColumn ?? c + 1));
    markerPipeline.publish(OWNER, model, [{ severity: monaco.MarkerSeverity.Error, message, source: 'XAML Preview', code: kind, startLineNumber: l, startColumn: c, endLineNumber: l, endColumn: endCol }]);
  }

  async refresh(reason: RefreshReason): Promise<void> {
    const path = this.target;
    const doc = path ? EditorService.getDocument(path) : undefined;
    if (!path || !doc) return;
    if (this.typeTimer && reason !== 'type') {
      clearTimeout(this.typeTimer);
      this.typeTimer = null;
    }
    const my = ++this.seq;
    if (!pvEnabled()) return void patchPreview({ status: 'offline', stale: true, notice: 'XAML preview is disabled in Settings ▸ Editor ▸ XAML Preview.' });
    patchPreview({ status: 'rendering', notice: null });
    const text = doc.model.getValue();
    const s = usePreview.getState();
    let built: BuiltRequest;
    try {
      built = await buildRequest(path, text, { ...sizeFor(text, s), dpi: s.dpi, background: 'transparent' }, { askTrust: reason !== 'type' });
    } catch (e) {
      return void patchPreview({ status: 'offline', notice: `Could not prepare the render request: ${e instanceof Error ? e.message : String(e)}` });
    }
    if (my !== this.seq) return;
    this.deps = built.deps;
    this.lastBuilt = built;
    patchPreview({ buildCsproj: built.needsBuild ? (built.csproj ?? null) : null });
    const res = await previewHost.render(built.req);
    if (res.cancelled || my !== this.seq) return;
    await this.apply(path, doc, res, built);
  }

  private async apply(path: string, doc: Doc, res: RenderResult, built: BuiltRequest): Promise<void> {
    const notes = built.notes.length ? built.notes.join(' ') : null;
    if (res.offline) {
      const h = usePreviewHost.getState();
      return void patchPreview({ status: 'offline', stale: true, notice: h.message ?? res.error?.message ?? 'The preview host is not available.' });
    }
    const warnings = res.warnings ?? [];
    if (!res.ok) {
      const e = res.error ?? { kind: 'internal' as const, message: 'Render failed.' };
      this.publishError(doc.model, e.kind, e.message, e.line, e.col);
      return void patchPreview({ status: 'error', error: e, warnings, stale: true, elapsedMs: res.elapsedMs, notice: notes });
    }
    let bytes: Uint8Array | null = null;
    try {
      bytes = res.pngBase64 ? b64(res.pngBase64) : res.pngPath ? await platform().fs.readBytes(res.pngPath) : null;
    } catch (e) {
      return void patchPreview({ status: 'offline', stale: true, notice: `Could not read the rendered image: ${e instanceof Error ? e.message : String(e)}` });
    }
    if (!bytes) return void patchPreview({ status: 'error', error: { kind: 'internal', message: 'The host returned no image.' } });
    const blob = new Blob([bytes as BlobPart], { type: 'image/png' });
    const old = usePreview.getState().image;
    const scale = res.scale ?? 1;
    const index = buildIndex(res.elements ?? [], res.sourceMap ?? []);
    this.clearMarkers();
    patchPreview({
      status: 'ok', stale: false, error: null, warnings, elapsedMs: res.elapsedMs, rootType: res.rootType ?? '', notice: notes, elements: res.elements ?? [], index,
      hoverUid: null, selectedUid: null,
      image: { url: URL.createObjectURL(blob), blob, pixelWidth: res.pixelWidth ?? 0, pixelHeight: res.pixelHeight ?? 0, scale, layoutWidth: res.layoutWidth ?? 0, layoutHeight: res.layoutHeight ?? 0, rootType: res.rootType ?? '' },
    });
    if (old) setTimeout(() => URL.revokeObjectURL(old.url), 1000); // after the <img> swapped (no flicker)
    const pos = EditorService.activeEditor?.getPosition();
    if (pos) this.applyCaret(pos.lineNumber, pos.column);
    if (path !== this.target) this.clearMarkers();
  }

  /** Click in the preview → select the element's source range (Ctrl = opening tag only, double-click = text-like attribute value). */
  async clickAt(xDip: number, yDip: number, mode: 'element' | 'tag' | 'attribute'): Promise<void> {
    const s = usePreview.getState();
    if (!s.index) return;
    const local = uidAtPoint(s.elements, xDip, yDip);
    const hit = await previewHost.hitTest(xDip, yDip);
    const chain = hit?.chain?.length ? hit.chain : local.chain;
    const uid = [hit?.uid, ...chain].find((u) => !!u && s.index?.spans.has(u)) ?? null;
    if (uid) await this.reveal(uid, mode);
  }

  async reveal(uid: string, mode: 'element' | 'tag' | 'attribute'): Promise<void> {
    const span = usePreview.getState().index?.spans.get(uid);
    const path = this.target;
    if (!span || !path) return;
    if (!EditorService.activeEditor || docKey(EditorService.activePath ?? '') !== docKey(path)) await EditorService.openFile(path);
    const ed = EditorService.activeEditor;
    const model = ed?.getModel();
    if (!ed || !model) return;
    let range = { startLineNumber: span.startLine, startColumn: span.startCol, endLineNumber: mode === 'element' ? span.endLine : (span.tagEndLine ?? span.endLine), endColumn: mode === 'element' ? span.endCol : (span.tagEndCol ?? span.endCol) };
    if (mode === 'attribute') {
      try {
        const doc = parseXaml(model.getValue(), 0);
        const el = elementAt(doc, model.getOffsetAt({ lineNumber: span.startLine, column: span.startCol }) + 1);
        const attr = el ? TEXT_ATTRS.map((n) => findAttribute(el, n)).find((a) => !!a) : undefined;
        if (attr) {
          const a = model.getPositionAt(attr.valueRange.start);
          const b = model.getPositionAt(attr.valueRange.end);
          range = { startLineNumber: a.lineNumber, startColumn: a.column, endLineNumber: b.lineNumber, endColumn: b.column };
        }
      } catch { /* keep the element range */ }
    }
    this.suppressCaretUntil = Date.now() + 400;
    ed.setSelection(range);
    ed.revealRangeInCenterIfOutsideViewport(range);
    ed.focus();
    patchPreview({ selectedUid: uid, caretUid: uid });
  }

  async buildThenPreview(): Promise<void> {
    const proj = usePreview.getState().buildCsproj;
    if (!proj) return void this.refresh('manual');
    const { BuildService } = await import('@/features/build/buildService');
    notify({ kind: 'info', title: 'XAML preview', message: 'Building the project, then refreshing the preview…', timeoutMs: 3000 });
    await BuildService.buildProject('build', proj);
    await this.refresh('manual');
  }

  get currentPath(): string | null {
    return this.target;
  }
  get dependencies(): ReadonlySet<string> {
    return this.deps;
  }
  get lastRequest(): BuiltRequest | null {
    return this.lastBuilt;
  }
}

export const previewController = new PreviewController();
