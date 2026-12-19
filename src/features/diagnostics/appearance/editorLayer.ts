import type * as M from 'monaco-editor';
import { getDiagConfig, type DiagConfig } from '../config';
import { SEV_NAME_OF, TAG_DEPRECATED, TAG_UNNECESSARY, type SevName } from '../types';
import { isNativeLook, LAYERED } from './css';

const MAX_INLINE = 200;
const RANK: Record<SevName, number> = { error: 4, warning: 3, info: 2, hint: 1 };

/**
 * Per-editor decoration layer on top of the (already filtered) Monaco markers of the attached model:
 *   • inline text styling for customised error/warning/info/hint categories (`kk-dx-<cat>`),
 *   • gutter glyphs, overview/minimap marks for hints,
 *   • inline messages (“error lens”) — visible lines only, ≤ 200, throttled.
 * It reads `getModelMarkers`, so it always shows exactly what the pipeline published. Disposed with the editor;
 * when nothing is enabled the collection is empty and no listener does any work.
 */
export class DiagnosticsLayer {
  private readonly coll: M.editor.IEditorDecorationsCollection;
  private readonly subs: M.IDisposable[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;

  constructor(private readonly monaco: typeof M, private readonly ed: M.editor.ICodeEditor) {
    this.coll = ed.createDecorationsCollection();
    this.subs.push(
      monaco.editor.onDidChangeMarkers((uris) => {
        const m = ed.getModel();
        if (m && uris.some((u) => u.toString() === m.uri.toString())) this.schedule(100);
      }),
      ed.onDidChangeModel(() => this.schedule(0)),
      ed.onDidScrollChange((e) => { if (e.scrollTopChanged && getDiagConfig().inline.mode === 'allLines') this.schedule(150); }),
      ed.onDidChangeCursorPosition(() => { if (getDiagConfig().inline.mode === 'currentLine') this.schedule(80); }),
      ed.onDidDispose(() => this.dispose()),
    );
    this.schedule(0);
  }

  refresh(): void {
    this.schedule(0);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.timer) clearTimeout(this.timer);
    this.subs.forEach((s) => s.dispose());
    this.coll.clear();
  }

  private schedule(ms: number): void {
    if (this.disposed || this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      if (!this.disposed) this.run();
    }, ms);
  }

  private run(): void {
    const cfg = getDiagConfig();
    const model = this.ed.getModel();
    if (!model || model.isDisposed()) return this.coll.clear();
    const styled = cfg.masters.squiggles ? LAYERED.filter((c) => !isNativeLook(c, cfg.styles[c], cfg.theme)) : [];
    const gutter = LAYERED.some((c) => cfg.styles[c].gutter);
    const hintMarks = cfg.styles.hint.overview || cfg.styles.hint.minimap;
    const inline = cfg.inline.mode !== 'off';
    if (styled.length === 0 && !gutter && !hintMarks && !inline) return this.coll.clear();
    const markers = this.monaco.editor.getModelMarkers({ resource: model.uri });
    const decos: M.editor.IModelDeltaDecoration[] = [];
    const bestPerLine = new Map<number, M.editor.IMarker>();
    for (const m of markers) {
      const name = SEV_NAME_OF[m.severity];
      const tagged = !!m.tags?.some((t) => t === TAG_UNNECESSARY || t === TAG_DEPRECATED);
      if (!name || (name === 'hint' && tagged)) continue;
      const st = cfg.styles[name];
      const range = new this.monaco.Range(m.startLineNumber, m.startColumn, m.endLineNumber, m.endColumn);
      const options: M.editor.IModelDecorationOptions = {};
      let used = false;
      if (styled.includes(name)) {
        options.inlineClassName = `kk-dx-${name}`;
        used = true;
      }
      if (name === 'hint') {
        const color = st[cfg.theme].overview ?? 'var(--kk-dx-hint-underline)';
        if (st.overview) options.overviewRuler = { color: resolveColor(color), position: this.monaco.editor.OverviewRulerLane.Right };
        if (st.minimap) options.minimap = { color: resolveColor(color), position: this.monaco.editor.MinimapPosition.Inline };
        used ||= st.overview || st.minimap;
      }
      if (used) decos.push({ range, options });
      if (st.gutter) decos.push({ range: new this.monaco.Range(m.startLineNumber, 1, m.startLineNumber, 1), options: { glyphMarginClassName: `kk-dx-glyph kk-dx-glyph-${name}`, glyphMarginHoverMessage: { value: m.message } } });
      if (inline) {
        const cur = bestPerLine.get(m.startLineNumber);
        if (!cur || (SEV_NAME_OF[cur.severity] && RANK[name] > RANK[SEV_NAME_OF[cur.severity]])) bestPerLine.set(m.startLineNumber, m);
      }
    }
    if (inline) decos.push(...this.inlineDecorations(cfg, bestPerLine));
    this.coll.set(decos);
  }

  private inlineDecorations(cfg: DiagConfig, perLine: Map<number, M.editor.IMarker>): M.editor.IModelDeltaDecoration[] {
    const model = this.ed.getModel();
    if (!model) return [];
    const visible = new Set<number>();
    if (cfg.inline.mode === 'currentLine') {
      const p = this.ed.getPosition();
      if (p) visible.add(p.lineNumber);
    } else {
      for (const r of this.ed.getVisibleRanges()) for (let l = r.startLineNumber; l <= r.endLineNumber; l++) visible.add(l);
    }
    const out: M.editor.IModelDeltaDecoration[] = [];
    const min = RANK[cfg.inline.minSeverity];
    const lineCount = model.getLineCount();
    for (const line of [...visible].sort((a, b) => a - b)) {
      if (out.length >= MAX_INLINE) break;
      // Visible ranges can still describe the PREVIOUS model right after a tab switch: "Illegal value for lineNumber".
      if (line < 1 || line > lineCount) continue;
      const m = perLine.get(line);
      const name = m ? SEV_NAME_OF[m.severity] : undefined;
      if (!m || !name || RANK[name] < min) continue;
      const first = m.message.split(/\r?\n/, 1)[0];
      const text = first.length > cfg.inline.maxLength ? `${first.slice(0, cfg.inline.maxLength - 1)}…` : first;
      const col = model.getLineMaxColumn(line);
      out.push({ range: new this.monaco.Range(line, col, line, col), options: { after: { content: text, inlineClassName: `kk-dx-msg kk-dx-msg-${name}`, cursorStops: this.monaco.editor.InjectedTextCursorStops.None }, showIfCollapsed: true } });
    }
    return out;
  }
}

/** Overview ruler / minimap need a concrete color (no CSS vars): fall back to the well-known Rider palette. */
function resolveColor(c: string): string {
  if (c.startsWith('#')) return c;
  return '#9A9DA3';
}
