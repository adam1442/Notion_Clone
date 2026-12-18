import { create } from 'zustand';
import { EditorService } from '@/features/editor/service/EditorService';
import { getSetting } from '@/features/settings/api';
import { isPowerSave } from '@/features/resources/powerSave';
import { cancelEvaluations, evaluate, isCancelled } from './evalService';
import { extractExpression } from './expression';
import { useDebug, type EvalResult } from './state';

export interface Tip { id: number; expr: string; x: number; y: number; /** Top edge of the source line (used when the tip opens above it). */ lineTop: number; above: boolean; pinned: boolean; state: 'loading' | 'ok' | 'error'; result?: EvalResult; error?: string }
interface Store { hover?: Tip; pinned: Tip[] }
export const useDataTips = create<Store>(() => ({ pinned: [] }));
let nextId = 1;
/** Id of the hover the user currently wants; results of older ones are dropped (never replace a tip the user is reading with a stale one). */
let wantId = 0;
const cache = new Map<string, EvalResult>();
let cacheEpoch = -1;
/** Grace periods: leaving the word/tip must not make the tip vanish before the pointer can travel into it. */
const HIDE_MS = 800;
const SWITCH_MS = 450;
const SHOW_MS = 150;

const patch = (id: number, changes: Partial<Tip>): void => useDataTips.setState((s) => ({ hover: s.hover?.id === id ? { ...s.hover, ...changes } : s.hover, pinned: s.pinned.map((t) => t.id === id ? { ...t, ...changes } : t) }));
/**
 * `swap` = another tip is already on screen: evaluate in the background and replace it only once the new value is
 * known. An expression that cannot be evaluated then leaves the visible tip alone (it closes through the hide timer).
 */
async function fill(tip: Tip, swap = false): Promise<void> {
  const s = useDebug.getState();
  if (cacheEpoch !== s.epoch) { cache.clear(); cacheEpoch = s.epoch; }
  const show = (r: EvalResult): void => {
    if (!swap) { patch(tip.id, { state: 'ok', result: r, error: undefined }); return; }
    if (wantId === tip.id) useDataTips.setState({ hover: { ...tip, state: 'ok', result: r } });
  };
  const hit = cache.get(tip.expr); if (hit) { show(hit); return; }
  try { const r = await evaluate(tip.expr, 'hover', tip.pinned ? `hover:pin${tip.id}` : 'hover'); cache.set(tip.expr, r); show(r); }
  catch (e) {
    if (isCancelled(e) || swap) return;
    // Like Rider: a hover that cannot be evaluated (types, namespaces, locals out of scope) shows nothing; pinned tips keep the error.
    if (!tip.pinned) { if (useDataTips.getState().hover?.id === tip.id) useDataTips.setState({ hover: undefined }); return; }
    patch(tip.id, { state: 'error', error: e instanceof Error ? e.message : String(e) });
  }
}
export interface TipAnchor { x: number; lineTop: number; lineBottom: number }
export function showHover(expr: string, a: TipAnchor): void {
  const above = window.innerHeight - a.lineBottom < 290 && a.lineTop > 290;
  const tip: Tip = { id: nextId++, expr, x: a.x, y: a.lineBottom - 1, lineTop: a.lineTop, above, pinned: false, state: 'loading' };
  wantId = tip.id; keepHover();
  const swap = !!useDataTips.getState().hover;
  if (!swap) useDataTips.setState({ hover: tip });
  void fill(tip, swap);
}
let hideTimer: ReturnType<typeof setTimeout> | undefined;
export const keepHover = (): void => { if (hideTimer) clearTimeout(hideTimer); hideTimer = undefined; };
export const closeHover = (): void => { keepHover(); wantId = 0; cancelEvaluations('hover'); if (useDataTips.getState().hover) useDataTips.setState({ hover: undefined }); };
export function pinHover(): void {
  const h = useDataTips.getState().hover; if (!h) return;
  useDataTips.setState((s) => ({ hover: undefined, pinned: [...s.pinned, { ...h, pinned: true }] }));
}
export const unpin = (id: number): void => { cancelEvaluations(`hover:pin${id}`); useDataTips.setState((s) => ({ pinned: s.pinned.filter((t) => t.id !== id) })); };
export const hideSoon = (): void => { keepHover(); hideTimer = setTimeout(closeHover, HIDE_MS); };

/**
 * Data tips are a custom React popup driven by editor mouse events rather than a Monaco `registerHoverProvider`:
 * Monaco hover widgets only render markdown, so they can neither host an expandable tree nor be pinned.
 */
export function installDataTips(): void {
  useDebug.subscribe((s, prev) => {
    if (s.status !== 'paused' && prev.status === 'paused') { closeHover(); for (const t of useDataTips.getState().pinned) cancelEvaluations(`hover:pin${t.id}`); useDataTips.setState({ pinned: [] }); }
    else if (s.status === 'paused' && s.epoch !== prev.epoch) { closeHover(); for (const t of useDataTips.getState().pinned) { patch(t.id, { state: 'loading' }); void fill(t); } }
  });
  EditorService.registerEditorContribution((ed, monaco) => {
    let timer: ReturnType<typeof setTimeout> | undefined; let lastKey = '';
    const onMove = (e: import('monaco-editor').editor.IEditorMouseEvent): void => {
      const dbg = useDebug.getState();
      if (dbg.status !== 'paused' || dbg.frameId === undefined || !getSetting<boolean>('debug.hoverEvaluate')) return;
      if (isPowerSave() && !e.event.ctrlKey) return;
      const model = ed.getModel(); const t = e.target;
      if (!model || t.type !== monaco.editor.MouseTargetType.CONTENT_TEXT || !t.position) { if (timer) clearTimeout(timer); hideSoon(); return; }
      const sel = ed.getSelection(); let expr: string | undefined; let startCol = t.position.column;
      if (sel && !sel.isEmpty() && sel.containsPosition(t.position)) { expr = model.getValueInRange(sel).trim().slice(0, 300) || undefined; startCol = sel.getStartPosition().column; }
      else { const f = extractExpression(model.getLineContent(t.position.lineNumber), t.position.column - 1); expr = f?.expr; if (f) startCol = f.start + 1; }
      if (!expr) { if (timer) clearTimeout(timer); hideSoon(); return; }
      const key = `${t.position.lineNumber}:${expr}`;
      if (key === lastKey && useDataTips.getState().hover) { if (timer) clearTimeout(timer); timer = undefined; keepHover(); return; }
      // A tip is on screen and the pointer wandered onto something else (usually on its way to the tip): wait before switching.
      const switching = !!useDataTips.getState().hover;
      if (timer) clearTimeout(timer); cancelEvaluations('hover'); if (!switching) keepHover(); else hideSoon();
      const line = t.position.lineNumber; const mouseX = e.event.posx;
      timer = setTimeout(() => {
        lastKey = key;
        const box = ed.getDomNode()?.getBoundingClientRect(); const vis = ed.getScrolledVisiblePosition({ lineNumber: line, column: startCol });
        if (!box || !vis) return;
        const lineTop = box.top + vis.top; let x = box.left + vis.left;
        if (mouseX > x + 380) x = mouseX - 200; // the tip must lie under the pointer, whatever the expression's start is
        showHover(expr, { x, lineTop, lineBottom: lineTop + vis.height });
      }, switching ? SWITCH_MS : SHOW_MS);
    };
    const ds = [ed.onMouseMove(onMove), ed.onMouseLeave(() => { if (timer) clearTimeout(timer); hideSoon(); }), ed.onDidScrollChange((e) => { if (e.scrollTopChanged || e.scrollLeftChanged) closeHover(); }), ed.onDidChangeModel(closeHover), ed.onMouseDown(closeHover), ed.onKeyDown((e) => { if (e.keyCode === monaco.KeyCode.Escape) closeHover(); })];
    return { dispose: () => { if (timer) clearTimeout(timer); ds.forEach((d) => d.dispose()); } };
  });
}
