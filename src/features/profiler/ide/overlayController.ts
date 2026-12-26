import type { editor, IDisposable, IRange } from 'monaco-editor';
import { listDocs } from '@/features/editor/service/documents';
import { isPowerSave } from '@/features/resources/powerSave';
import { getSetting, onDidChange } from '@/features/settings/api';
import { HEAT_COLORS, SEVERITY_COLORS, heatBucket, locateMethodLine, methodEndLine, cpuLensText, type Bucket } from './overlayModel';
import { useOverlay, type FileOverlay, type OverlayMethod } from './overlayStore';
import { fileKey } from './pathKey';
import './overlay.css';

/**
 * Editor side of the Profiler lens, one controller per editor (attached lazily by overlayRegister.ts only while overlay data
 * exists and `profiler.editor.overlay` is on). Draws: a thin heat bar in the line-decoration gutter per method, overview ruler and
 * minimap marks for hot methods / findings, a hover card (What / Why / Fix) on the declaration line, and a "recorded before your
 * latest edit" note when the file is stale. Decorations are Monaco-tracked, so they follow edits; the method is re-located by
 * name before every draw and dropped (never drawn on a wrong line) when it can no longer be found.
 */
export type Mon = typeof import('monaco-editor');
const IDLE_MS = 250;
const md = (s: string): string => s.replace(/[\\`*_{}[\]<>#|~]/g, '\\$&');

export interface PlannedDeco { startLine: number; endLine: number; bucket: Bucket; method: OverlayMethod; declOnly?: boolean }

/** Pure planning step (also used by tests): which decorations a file needs for the current text. */
export function planDecorations(file: FileOverlay, getLine: (n: number) => string, lineCount: number): PlannedDeco[] {
  const out: PlannedDeco[] = [];
  const used = new Set<number>();
  for (const m of file.methods) {
    const start = locateMethodLine(getLine, lineCount, m);
    if (start === null || used.has(start)) continue;
    used.add(start);
    out.push({ startLine: start, endLine: methodEndLine(getLine, lineCount, start), bucket: heatBucket(m.percent), method: m });
  }
  return out;
}

function hoverFor(file: FileOverlay, m: OverlayMethod, stale: boolean): string {
  const parts: string[] = [`**Profiler** · ${md(m.full)}`, `${cpuLensText(m)} _(wall-clock sample time, estimated from sampling; includes called methods)_`];
  for (const f of file.findings.filter((x) => x.severity !== 'good' && (x.methodId === m.methodId || x.line === m.line)).slice(0, 2)) {
    parts.push(`---\n**${md(f.title)}**${f.confidence === 'suspected' ? ' _(Suspected)_' : ''}\n\n**What:** ${md(f.what)}\n\n**Why it matters:** ${md(f.why)}\n\n**How to fix:** ${md(f.fix)}`);
  }
  if (stale) parts.push('_Recorded before your latest edit - numbers may no longer match this code._');
  parts.push('Open in Profiler: **Ctrl+Alt+Shift+R** · or click the CodeLens above the method.');
  return parts.join('\n\n');
}

export function attachOverlay(ed: editor.IStandaloneCodeEditor, monaco: Mon): IDisposable {
  const collection = ed.createDecorationsCollection();
  let sig = '';
  let timer: ReturnType<typeof setTimeout> | undefined;
  let baseVersion = -1;
  let baseModelId = '';
  let disposed = false;

  const draw = (): void => {
    timer = undefined;
    if (disposed) return;
    const model = ed.getModel();
    const data = useOverlay.getState().data;
    const path = model ? listDocs().find((d) => d.model === model)?.path : undefined;
    const file = data && path && getSetting<boolean>('profiler.editor.overlay') !== false ? data.files[fileKey(path)] : undefined;
    if (!model || !file) { if (sig) collection.clear(); sig = ''; return; }
    if (baseModelId !== model.id || baseVersion < 0) { baseModelId = model.id; baseVersion = model.getVersionId(); }
    const edited = model.getVersionId() !== baseVersion;
    const stale = file.stale || edited;
    const plan = planDecorations(file, (n) => model.getLineContent(n), model.getLineCount());
    const next = `${model.id}|${data!.sessionId}|${stale ? 1 : 0}|${plan.map((p) => `${p.startLine}-${p.endLine}:${p.bucket}:${p.method.key}:${Math.round(p.method.percent * 10)}`).join(',')}|${file.findings.map((f) => f.id).join(',')}`;
    if (next === sig) return; // nothing changed: no decoration churn
    sig = next;
    const decos: editor.IModelDeltaDecoration[] = [];
    const sticky = monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges;
    const range = (a: number, b: number, endCol = 1): IRange => ({ startLineNumber: a, startColumn: 1, endLineNumber: b, endColumn: endCol });
    for (const p of plan) {
      const hot = p.bucket >= 3;
      const sevFinding = file.findings.find((f) => f.severity !== 'good' && (f.methodId === p.method.methodId || f.line === p.method.line));
      decos.push({
        range: range(p.startLine, p.endLine),
        options: {
          isWholeLine: true, stickiness: sticky,
          linesDecorationsClassName: `kk-prof-bar kk-prof-h${p.bucket}${stale ? ' kk-prof-stale' : ''}`,
          overviewRuler: hot || sevFinding ? { color: sevFinding ? SEVERITY_COLORS[sevFinding.severity] : HEAT_COLORS[p.bucket], position: monaco.editor.OverviewRulerLane.Right } : undefined,
          minimap: hot || sevFinding ? { color: sevFinding ? SEVERITY_COLORS[sevFinding.severity] : HEAT_COLORS[p.bucket], position: monaco.editor.MinimapPosition.Inline } : undefined,
        },
      });
      decos.push({ range: range(p.startLine, p.startLine, model.getLineMaxColumn(p.startLine)), options: { stickiness: sticky, hoverMessage: { value: hoverFor(file, p.method, stale) } } });
    }
    if (stale && plan.length) {
      decos.push({ range: range(1, 1, model.getLineMaxColumn(1)), options: { stickiness: sticky, after: { content: '  ⏱ recorded before your latest edit', inlineClassName: 'kk-prof-stale-note' } } });
    }
    collection.set(decos);
  };

  const schedule = (): void => {
    if (disposed) return;
    if (timer) clearTimeout(timer);
    // Typing is never blocked: the work runs after a quiet period, and not at all while Power Save is on and only the text changed.
    timer = setTimeout(() => { const w = globalThis as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }; if (w.requestIdleCallback) w.requestIdleCallback(draw, { timeout: 500 }); else draw(); }, IDLE_MS);
  };

  const subs: IDisposable[] = [
    ed.onDidChangeModel(() => { baseVersion = -1; schedule(); }),
    ed.onDidChangeModelContent(() => { if (!isPowerSave()) schedule(); }),
  ];
  const off = [useOverlay.subscribe((s, p) => { if (s.version !== p.version) { baseVersion = -1; schedule(); } }), onDidChange('profiler.editor.overlay', () => schedule())];
  schedule();
  return {
    dispose(): void {
      disposed = true;
      if (timer) clearTimeout(timer);
      subs.forEach((s) => s.dispose());
      off.forEach((f) => f());
      collection.clear();
    },
  };
}
