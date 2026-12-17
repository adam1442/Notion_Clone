import { create } from 'zustand';
import { EditorService } from '@/features/editor/service/EditorService';
import { getSetting } from '@/features/settings/api';
import { isPowerSave } from '@/features/resources/powerSave';
import { cancelEvaluations, evaluate, isCancelled } from './evalService';
import { extractExpression } from './expression';
import { useDebug, type EvalResult } from './state';

export interface Tip { id: number; expr: string; x: number; y: number; pinned: boolean; state: 'loading' | 'ok' | 'error'; result?: EvalResult; error?: string }
interface Store { hover?: Tip; pinned: Tip[] }
export const useDataTips = create<Store>(() => ({ pinned: [] }));
let nextId = 1;
const cache = new Map<string, EvalResult>();
let cacheEpoch = -1;

const patch = (id: number, changes: Partial<Tip>): void => useDataTips.setState((s) => ({ hover: s.hover?.id === id ? { ...s.hover, ...changes } : s.hover, pinned: s.pinned.map((t) => t.id === id ? { ...t, ...changes } : t) }));
async function fill(tip: Tip): Promise<void> {
  const s = useDebug.getState();
  if (cacheEpoch !== s.epoch) { cache.clear(); cacheEpoch = s.epoch; }
  const hit = cache.get(tip.expr); if (hit) { patch(tip.id, { state: 'ok', result: hit }); return; }
  try { const r = await evaluate(tip.expr, 'hover', tip.pinned ? `hover:pin${tip.id}` : 'hover'); cache.set(tip.expr, r); patch(tip.id, { state: 'ok', result: r, error: undefined }); }
  catch (e) {
    if (isCancelled(e)) return;
    // Like Rider: a hover that cannot be evaluated (types, namespaces, locals out of scope) shows nothing; pinned tips keep the error.
    if (!tip.pinned) { if (useDataTips.getState().hover?.id === tip.id) useDataTips.setState({ hover: undefined }); return; }
    patch(tip.id, { state: 'error', error: e instanceof Error ? e.message : String(e) });
  }
}
export function showHover(expr: string, x: number, y: number): void {
  const tip: Tip = { id: nextId++, expr, x, y, pinned: false, state: 'loading' };
  useDataTips.setState({ hover: tip }); void fill(tip);
}
export const closeHover = (): void => { cancelEvaluations('hover'); if (useDataTips.getState().hover) useDataTips.setState({ hover: undefined }); };
export function pinHover(): void {
  const h = useDataTips.getState().hover; if (!h) return;
  useDataTips.setState((s) => ({ hover: undefined, pinned: [...s.pinned, { ...h, pinned: true }] }));
}
export const unpin = (id: number): void => { cancelEvaluations(`hover:pin${id}`); useDataTips.setState((s) => ({ pinned: s.pinned.filter((t) => t.id !== id) })); };
let hideTimer: ReturnType<typeof setTimeout> | undefined;
export const hideSoon = (): void => { if (hideTimer) clearTimeout(hideTimer); hideTimer = setTimeout(closeHover, 350); };
export const keepHover = (): void => { if (hideTimer) clearTimeout(hideTimer); hideTimer = undefined; };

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
      const sel = ed.getSelection(); let expr: string | undefined;
      if (sel && !sel.isEmpty() && sel.containsPosition(t.position)) expr = model.getValueInRange(sel).trim().slice(0, 300) || undefined;
      else expr = extractExpression(model.getLineContent(t.position.lineNumber), t.position.column - 1)?.expr;
      if (!expr) { if (timer) clearTimeout(timer); hideSoon(); return; }
      const key = `${t.position.lineNumber}:${expr}`;
      if (key === lastKey && useDataTips.getState().hover) { keepHover(); return; }
      if (timer) clearTimeout(timer); cancelEvaluations('hover'); keepHover();
      const x = e.event.posx; const y = e.event.posy + 16;
      timer = setTimeout(() => { lastKey = key; showHover(expr, x, y); }, 150);
    };
    const ds = [ed.onMouseMove(onMove), ed.onMouseLeave(() => { if (timer) clearTimeout(timer); hideSoon(); }), ed.onDidScrollChange(closeHover), ed.onDidChangeModel(closeHover), ed.onMouseDown(closeHover), ed.onKeyDown((e) => { if (e.keyCode === monaco.KeyCode.Escape) closeHover(); })];
    return { dispose: () => { if (timer) clearTimeout(timer); ds.forEach((d) => d.dispose()); } };
  });
}
