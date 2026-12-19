import type { editor } from 'monaco-editor';
import { create } from 'zustand';
import { EditorService } from '@/features/editor/service/EditorService';
import { getSetting, onDidChange } from '@/features/settings/api';
import { isPowerSave } from '@/features/resources/powerSave';
import { cancelEvaluations, evaluate, isCancelled } from './evalService';
import { extractExpression } from './expression';
import { inHull, inRect, safeZone, type Rect } from './tipGeometry';
import { useDebug, type EvalResult } from './state';

export interface Tip {
  id: number; expr: string; pinned: boolean; state: 'loading' | 'ok' | 'error'; result?: EvalResult; error?: string;
  /** Token rectangle in client coordinates (hover tips are placed against it). */
  anchor: Rect; /** Pinned tips float at a fixed position (draggable). */ pos?: { left: number; top: number }; stale?: boolean;
}
interface Store { hover?: Tip; pinned: Tip[] }
export const useDataTips = create<Store>(() => ({ pinned: [] }));
export const MAX_PINNED = 5;
export const POPUP_SELECTOR = '[data-kk-datatip="hover"]';

/**
 * Root causes of the “tip vanishes” report (found by reading the previous implementation; there is no Windows machine in
 * the build sandbox to trace live events — see DECISIONS D19-1):
 *  1. the popup opened in a *loading* state and was removed when `evaluate` failed (keywords, types, namespaces);
 *  2. leaving the token armed an 800 ms hide timer and *every* other token on the way to the popup restarted a 450 ms
 *     “switch” timer, which swapped or closed the tip under the pointer;
 *  3. `epoch` bumps right after a stop (refresh → selectFrame) closed freshly opened tips;
 *  4. `cancelEvaluations('hover')` also matched the pinned channels (`hover:pinN`).
 * New design: evaluate first, show only on success; a convex-hull safe zone instead of per-token timers; one close timer.
 */
type Cached = { ok: true; r: EvalResult } | { ok: false; error: string };
const cache = new Map<string, Cached>();
let nextId = 1;
let closeTimer: ReturnType<typeof setTimeout> | undefined;
let openTimer: ReturnType<typeof setTimeout> | undefined;
/** Key (`line:start:expr`) of the token a pending/visible tip belongs to; `dismissed` = closed by Esc while the pointer is still on it. */
let currentKey: string | undefined; let dismissedKey: string | undefined;
let tokenRect: Rect | undefined;
let detach: (() => void) | undefined; let evaluating = false;
let nativeOwner: editor.IStandaloneCodeEditor | undefined; let nativePrev: 'on' | 'off' | 'onKeyboardModifier' = 'on';

const setting = <T>(k: string): T => getSetting<T>(`debug.${k}`);
const popupEl = (): HTMLElement | null => document.querySelector<HTMLElement>(POPUP_SELECTOR);
const patchPinned = (id: number, changes: Partial<Tip>): void => useDataTips.setState((s) => ({ pinned: s.pinned.map((t) => t.id === id ? { ...t, ...changes } : t) }));
export const isDataTipOpen = (): boolean => !!useDataTips.getState().hover;

/** Monaco's own hover would draw a second popup over the same range; it is switched off while a tip is pending/open. */
function suppressNative(ed: editor.IStandaloneCodeEditor, monaco: typeof import('monaco-editor')): void {
  if (nativeOwner === ed) return;
  restoreNative();
  nativePrev = ed.getOption(monaco.editor.EditorOption.hover).enabled;
  nativeOwner = ed; ed.updateOptions({ hover: { enabled: 'off' } }); ed.trigger('kk-datatip', 'editor.action.hideHover', {});
}
function restoreNative(): void { if (nativeOwner) { try { nativeOwner.updateOptions({ hover: { enabled: nativePrev } }); } catch { /* editor disposed */ } nativeOwner = undefined; } }

export const cancelClose = (): void => { if (closeTimer) clearTimeout(closeTimer); closeTimer = undefined; };
/** Hides only the visible tip (a candidate that is still being opened must survive the old tip's close timer). */
function hideTip(): void { cancelClose(); detach?.(); detach = undefined; tokenRect = undefined; if (useDataTips.getState().hover) useDataTips.setState({ hover: undefined }); }
function scheduleClose(): void {
  if (closeTimer) return;
  closeTimer = setTimeout(() => { closeTimer = undefined; if (openTimer || evaluating) hideTip(); else closeHover(); }, Math.max(100, setting<number>('dataTipCloseDelayMs') || 350));
}
export function closeHover(byUser = false): void {
  cancelClose(); if (openTimer) clearTimeout(openTimer); openTimer = undefined;
  cancelEvaluations('hover'); detach?.(); detach = undefined; restoreNative();
  if (byUser) dismissedKey = currentKey;
  currentKey = undefined; tokenRect = undefined;
  if (useDataTips.getState().hover) useDataTips.setState({ hover: undefined });
}
/** While a tip is open: a window-level watcher (no timers) keeps it alive inside the safe zone or the popup. */
function attach(): void {
  if (detach) return;
  const onMove = (e: MouseEvent): void => {
    const el = popupEl(); const t = e.target as Element | null; const p = { x: e.clientX, y: e.clientY };
    const popup = el?.getBoundingClientRect();
    const inside = (!!el && !!t && el.contains(t)) || (!!tokenRect && inHull(safeZone(tokenRect, popup), p)) || (!!tokenRect && inRect(tokenRect, p, 2));
    if (inside) cancelClose(); else scheduleClose();
  };
  const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') closeHover(true); };
  const onLeave = (): void => scheduleClose();
  window.addEventListener('mousemove', onMove, true); window.addEventListener('keydown', onKey, true); document.documentElement.addEventListener('mouseleave', onLeave);
  detach = () => { window.removeEventListener('mousemove', onMove, true); window.removeEventListener('keydown', onKey, true); document.documentElement.removeEventListener('mouseleave', onLeave); };
}

interface Candidate { key: string; expr: string; rect: Rect }
async function present(c: Candidate): Promise<void> {
  const dbg = useDebug.getState(); if (dbg.status !== 'paused' || dbg.frameId === undefined) return;
  const ck = `${dbg.epoch}|${dbg.frameId}|${c.expr}`;
  let hit = cache.get(ck);
  if (!hit) {
    evaluating = true;
    try { hit = { ok: true, r: await evaluate(c.expr, 'hover', 'hover') }; }
    catch (e) { evaluating = false; if (isCancelled(e)) return; hit = { ok: false, error: e instanceof Error ? e.message : String(e) }; }
    evaluating = false;
    if (cache.size > 120) cache.clear(); cache.set(ck, hit);
  }
  if (currentKey !== c.key) return; // the pointer moved on while evaluating
  // Not evaluable (keyword, type name, out-of-scope local): nothing is shown, and Monaco's own hover is given back.
  if (!hit.ok) { currentKey = undefined; restoreNative(); return; }
  cancelClose(); detach?.(); detach = undefined; tokenRect = c.rect;
  useDataTips.setState({ hover: { id: nextId++, expr: c.expr, pinned: false, state: 'ok', result: hit.r, anchor: c.rect } });
  attach();
}
export function pinHover(): void {
  const h = useDataTips.getState().hover; if (!h) return;
  const r = popupEl()?.getBoundingClientRect(); const pos = { left: r?.left ?? h.anchor.left, top: r?.top ?? h.anchor.bottom + 2 };
  const dropped = useDataTips.getState().pinned.slice(0, Math.max(0, useDataTips.getState().pinned.length + 1 - MAX_PINNED));
  for (const t of dropped) cancelEvaluations(`pin${t.id}`);
  useDataTips.setState((s) => ({ pinned: [...s.pinned, { ...h, pinned: true, pos }].slice(-MAX_PINNED) }));
  closeHover();
}
export const unpin = (id: number): void => { cancelEvaluations(`pin${id}`); useDataTips.setState((s) => ({ pinned: s.pinned.filter((t) => t.id !== id) })); };
export const movePinned = (id: number, pos: { left: number; top: number }): void => patchPinned(id, { pos });

async function refreshPinned(): Promise<void> {
  for (const t of useDataTips.getState().pinned) {
    patchPinned(t.id, { stale: true });
    try { const r = await evaluate(t.expr, 'hover', `pin${t.id}`); patchPinned(t.id, { state: 'ok', result: r, error: undefined, stale: false }); }
    catch (e) { if (!isCancelled(e)) patchPinned(t.id, { state: 'error', error: e instanceof Error ? e.message : String(e), stale: false }); }
  }
}

/**
 * Custom React popup driven by editor mouse events (Monaco hover widgets only render markdown, so they can neither host an
 * expandable tree nor be pinned). Opens only while paused; closes on resume/step, Esc, scroll, edit, resize, another tip.
 */
export function installDataTips(): void {
  useDebug.subscribe((s, prev) => {
    if (s.status !== 'paused' && prev.status === 'paused') { closeHover(); for (const t of useDataTips.getState().pinned) cancelEvaluations(`pin${t.id}`); useDataTips.setState({ pinned: [] }); cache.clear(); }
    else if (s.status === 'paused' && s.epoch !== prev.epoch) { closeHover(); cache.clear(); if (useDataTips.getState().pinned.length) void refreshPinned(); }
  });
  onDidChange('debug.hoverEvaluate', () => closeHover());
  EditorService.registerEditorContribution((ed, monaco) => {
    const candidate = (e: editor.IEditorMouseEvent): Candidate | undefined => {
      const model = ed.getModel(); const t = e.target;
      if (!model || t.type !== monaco.editor.MouseTargetType.CONTENT_TEXT || !t.position) return undefined;
      const line = t.position.lineNumber; const sel = ed.getSelection();
      let expr: string | undefined; let s = t.position.column; let en = t.position.column + 1;
      if (sel && !sel.isEmpty() && sel.containsPosition(t.position)) {
        expr = model.getValueInRange(sel).trim().slice(0, 300) || undefined; s = sel.startColumn; en = sel.startLineNumber === sel.endLineNumber ? sel.endColumn : s + 1;
      } else { const f = extractExpression(model.getLineContent(line), t.position.column - 1); expr = f?.expr; if (f) { s = f.start + 1; en = f.end + 1; } }
      if (!expr) return undefined;
      const box = ed.getDomNode()?.getBoundingClientRect(); const a = ed.getScrolledVisiblePosition({ lineNumber: line, column: s }); const b = ed.getScrolledVisiblePosition({ lineNumber: line, column: en });
      if (!box || !a) return undefined;
      const top = box.top + a.top; const left = box.left + a.left;
      return { key: `${line}:${s}:${expr}`, expr, rect: { left, top, right: Math.max(left + 6, b ? box.left + b.left : left + 6), bottom: top + a.height } };
    };
    const onMove = (e: editor.IEditorMouseEvent): void => {
      const dbg = useDebug.getState();
      if (dbg.status !== 'paused' || dbg.frameId === undefined || !setting<boolean>('hoverEvaluate')) return;
      if ((setting<boolean>('dataTipRequireCtrl') || isPowerSave()) && !e.event.ctrlKey) return;
      const p = { x: e.event.posx, y: e.event.posy };
      // Inside the bridge between token and popup nothing may switch or close the tip.
      if (tokenRect && useDataTips.getState().hover && inHull(safeZone(tokenRect, popupEl()?.getBoundingClientRect()), p)) { cancelClose(); return; }
      const c = candidate(e);
      if (!c) { if (openTimer) clearTimeout(openTimer); openTimer = undefined; dismissedKey = undefined; if (!useDataTips.getState().hover) { currentKey = undefined; cancelEvaluations('hover'); restoreNative(); } return; }
      if (c.key === currentKey || c.key === dismissedKey) return;
      dismissedKey = undefined; if (openTimer) clearTimeout(openTimer); cancelEvaluations('hover');
      currentKey = c.key; suppressNative(ed, monaco);
      openTimer = setTimeout(() => { openTimer = undefined; void present(c); }, Math.max(100, setting<number>('dataTipDelayMs') || 200));
    };
    const close = (): void => { if (useDataTips.getState().hover || openTimer || currentKey) closeHover(); };
    const ds = [ed.onMouseMove(onMove), ed.onDidScrollChange((e) => { if (e.scrollTopChanged || e.scrollLeftChanged) close(); }), ed.onDidChangeModelContent(close), ed.onDidChangeModel(close), ed.onDidLayoutChange(close), ed.onMouseDown(close)];
    return { dispose: () => { ds.forEach((d) => d.dispose()); closeHover(); } };
  });
}
