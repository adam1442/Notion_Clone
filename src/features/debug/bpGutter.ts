import type { editor } from 'monaco-editor';
import { EditorService } from '@/features/editor/service/EditorService';
import { listDocs } from '@/features/editor/service/documents';
import { getSetting, onDidChange } from '@/features/settings/api';
import { showContextMenu, type MenuItem } from '@/ui/menuStore';
import { useBreakpoints } from './breakpoints';
import { describeBreakpoint, hexToRgb } from './bpVisual';
import { currentCaps, support, useDebug } from './state';
import { debugPathKey } from './paths';
import { useDebugUi } from './uiStore';
import { DebugSession } from './session';

const redraws = new Set<() => void>();
const KEYS = ['bpLineTint', 'bpTintColor', 'bpTintOpacity', 'bpGlyphSize', 'bpGhost'] as const;
const num = (key: string, lo: number, hi: number, fallback: number): number => { const v = Number(getSetting<number>(key)); return Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : fallback)); };
/** Glyph size and tint are CSS variables: one write, every editor follows, no decoration rebuild. */
function applyCss(): void {
  const s = document.documentElement.style; const rgb = hexToRgb(getSetting<string>('debug.bpTintColor')) ?? [224, 62, 62];
  s.setProperty('--kk-bp-size', `${num('debug.bpGlyphSize', 8, 20, 12)}px`);
  s.setProperty('--kk-bp-tint', `rgba(${rgb.join(',')},${num('debug.bpTintOpacity', 0, 60, 16) / 100})`);
}
let wired = false;
function wireSettings(): void {
  if (wired) return; wired = true; applyCss();
  for (const k of KEYS) onDidChange(`debug.${k}`, () => { applyCss(); redraws.forEach((r) => r()); });
}
type Hidden = { startLineNumber: number; endLineNumber: number };

/**
 * Breakpoint + execution-point decorations. Column order (left → right): breakpoint glyph (glyph margin, left lane),
 * line numbers, git change bars / blame (lines-decorations area). Glyphs are CSS-drawn and centred with
 * top/left 50 %, so they stay on the exact line at any line height or DPI.
 */
export function installBreakpointGutter(): void {
  wireSettings();
  EditorService.registerEditorContribution((ed, monaco) => {
    ed.updateOptions({ glyphMargin: true });
    const view = ed.createDecorationsCollection(); const track = ed.createDecorationsCollection(); const ghost = ed.createDecorationsCollection();
    let ids: string[] = []; let ghostLine = 0;
    const path = (): string | undefined => listDocs().find((d) => d.model === ed.getModel())?.path;
    const lane = { position: monaco.editor.GlyphMarginLane.Left };
    /** A breakpoint inside a folded region is drawn on the fold header. */
    const shown = (line: number): number => {
      const hidden = (ed as unknown as { getHiddenAreas?(): Hidden[] }).getHiddenAreas?.() ?? [];
      for (const r of hidden) if (line >= r.startLineNumber && line <= r.endLineNumber) return r.startLineNumber - 1;
      return line;
    };
    const draw = (): void => {
      const p = path(); const model = ed.getModel();
      if (!p || !model) { ids = []; view.clear(); track.clear(); return; }
      const st = useBreakpoints.getState(); const dbg = useDebug.getState(); const session = dbg.status !== 'idle';
      const list = st.items.filter((b) => debugPathKey(b.path) === debugPathKey(p) && b.line <= model.getLineCount());
      ids = list.map((b) => b.id);
      const frame = dbg.status === 'paused' ? dbg.frames.find((f) => f.id === dbg.frameId) : undefined;
      const cur = frame?.source?.path && debugPathKey(frame.source.path) === debugPathKey(p) && frame.line > 0 && frame.line <= model.getLineCount() ? frame.line : 0;
      const tint = getSetting<boolean>('debug.bpLineTint') !== false;
      const done = new Set<number>(); const out: editor.IModelDeltaDecoration[] = [];
      for (const b of list) {
        const at = shown(b.line); if (done.has(at)) continue; done.add(at);
        const d = describeBreakpoint(b, st.muted, session); const here = at === cur;
        out.push({ range: new monaco.Range(at, 1, at, 1), options: {
          isWholeLine: true, className: tint && d.tint && !here ? 'debug-bp-line' : undefined, lineNumberClassName: d.state === 'disabled' || d.state === 'muted' || d.state === 'unverified' ? undefined : 'debug-bp-linenum',
          glyphMargin: lane, glyphMarginClassName: `${d.cls}${here ? ' debug-at-current' : ''}`, glyphMarginHoverMessage: { value: d.tip }, stickiness: monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges } });
      }
      if (cur) out.push({ range: new monaco.Range(cur, 1, cur, 1), options: { isWholeLine: true, className: 'debug-current-line', ...(done.has(cur) ? {} : { glyphMargin: lane, glyphMarginClassName: 'debug-current-glyph' }) } });
      view.set(out);
      // Invisible, un-merged markers follow the real lines through edits (the visible ones may sit on a fold header).
      track.set(list.map((b) => ({ range: new monaco.Range(b.line, 1, b.line, 1), options: { stickiness: monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges } })));
    };
    redraws.add(draw);
    const onGhost = (line: number): void => {
      if (line === ghostLine) return; ghostLine = line;
      if (!line) { ghost.clear(); return; }
      ghost.set([{ range: new monaco.Range(line, 1, line, 1), options: { glyphMargin: lane, glyphMarginClassName: 'debug-bp debug-bp-ghost' } }]);
    };
    const atLine = (p: string, line: number) => useBreakpoints.getState().items.find((x) => debugPathKey(x.path) === debugPathKey(p) && x.line === line);
    const menuFor = (p: string, line: number, e: editor.IEditorMouseEvent): void => {
      const st = useBreakpoints.getState(); const b = atLine(p, line);
      const runHere: MenuItem = { id: 'run-here', label: 'Run to Here', run: () => void DebugSession.runToCursor(false, { path: p, line }) };
      const menu: MenuItem[] = b
        ? [{ id: 'edit', label: 'Edit Breakpoint…', run: () => useDebugUi.getState().editBreakpoint(b.id) },
          { id: 'disable', label: b.enabled ? 'Disable Breakpoint' : 'Enable Breakpoint', run: () => st.update(b.id, { enabled: !b.enabled, verified: false }) },
          { id: 'remove', label: 'Remove Breakpoint', run: () => st.remove([b.id]) }, runHere,
          { id: 'sep', label: '', separator: true }, { id: 'all', label: 'View All Breakpoints…', run: () => useDebugUi.getState().openBreakpoints() }]
        : [{ id: 'add', label: 'Add Line Breakpoint', run: () => st.toggle(p, line) },
          ...(support(currentCaps(), 'supportsConditionalBreakpoints') !== 'no' ? [{ id: 'cond', label: 'Add Conditional Breakpoint…', run: () => useDebugUi.getState().editBreakpoint(st.ensure(p, line)) }] : []),
          ...(support(currentCaps(), 'supportsLogPoints') !== 'no' ? [{ id: 'log', label: 'Add Log Point…', run: () => { const id = st.ensure(p, line); st.update(id, { logMessage: '' }); useDebugUi.getState().editBreakpoint(id); } }] : []), runHere];
      showContextMenu({ clientX: e.event.posx, clientY: e.event.posy, preventDefault: () => e.event.preventDefault() }, menu);
    };
    const offs = [useBreakpoints.subscribe(draw), useDebug.subscribe((s, prev) => { if (s.status !== prev.status || s.frameId !== prev.frameId || s.frames !== prev.frames) draw(); })];
    const ds = [ed.onDidChangeModel(draw), ed.onDidChangeHiddenAreas(draw),
      ed.onMouseDown((e) => {
        if (e.target.type !== monaco.editor.MouseTargetType.GUTTER_GLYPH_MARGIN || !e.target.position) return;
        const p = path(); if (!p) return; const line = e.target.position.lineNumber;
        if (e.event.rightButton) menuFor(p, line, e); else if (e.event.leftButton) { useBreakpoints.getState().toggle(p, line); onGhost(0); }
      }),
      ed.onMouseMove((e) => {
        if (!getSetting<boolean>('debug.bpGhost')) { onGhost(0); return; }
        const p = path(); const on = e.target.type === monaco.editor.MouseTargetType.GUTTER_GLYPH_MARGIN && e.target.position;
        onGhost(on && p && !atLine(p, on.lineNumber) ? on.lineNumber : 0);
      }),
      ed.onMouseLeave(() => onGhost(0)),
      ed.onDidChangeModelContent(() => {
        ids.forEach((id, i) => {
          const line = track.getRange(i)?.startLineNumber; const b = useBreakpoints.getState().items.find((x) => x.id === id);
          if (b && line && b.line !== line) useBreakpoints.getState().update(id, { line, verified: false, requestedLine: undefined });
        });
      })];
    draw();
    return { dispose: () => { redraws.delete(draw); offs.forEach((o) => o()); ds.forEach((d) => d.dispose()); view.clear(); track.clear(); ghost.clear(); } };
  });
}
