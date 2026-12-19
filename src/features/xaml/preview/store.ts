import { create } from 'zustand';
import type { ElementInfo, HostError, PreviewBackground, SourceSpan } from './protocol';
import { pvDefaultBackground, pvDefaultDpi, pvDefaultOverlays, pvDefaultSize } from './settings';

export type ZoomMode = 'fit' | '100' | '200' | 'custom';
export type SizeMode = 'doc' | 'preset' | 'custom' | 'content';
export type PreviewStatus = 'idle' | 'rendering' | 'ok' | 'error' | 'offline';

export interface PreviewImage { url: string; blob: Blob; pixelWidth: number; pixelHeight: number; scale: number; layoutWidth: number; layoutHeight: number; rootType: string }
export interface PreviewIndex { byUid: Map<string, ElementInfo>; spans: Map<string, SourceSpan>; spanList: SourceSpan[] }

export interface PreviewState {
  path: string | null;
  status: PreviewStatus;
  /** The picture shown is older than the buffer (edited since, or the host is offline). */
  stale: boolean;
  image: PreviewImage | null;
  index: PreviewIndex | null;
  elements: ElementInfo[];
  error: HostError | null;
  warnings: string[];
  elapsedMs: number | undefined;
  rootType: string;
  zoomMode: ZoomMode;
  zoom: number;
  background: PreviewBackground;
  sizeMode: SizeMode;
  presetW: number;
  presetH: number;
  customW: number;
  customH: number;
  landscape: boolean;
  dpi: number;
  showHover: boolean;
  showBounds: boolean;
  showGrid: boolean;
  showRulers: boolean;
  /** Pointer hover in the preview / caret in the editor / click selection / hover in the Structure window. */
  hoverUid: string | null;
  caretUid: string | null;
  selectedUid: string | null;
  outlineUid: string | null;
  /** Split-preview width in px (editor integration, P2). */
  splitWidth: number;
  notice: string | null;
  /** Set when project assemblies are wanted but not built: the .csproj to build (“Build then preview”). */
  buildCsproj: string | null;
}

export const usePreview = create<PreviewState>(() => ({
  path: null, status: 'idle', stale: false, image: null, index: null, elements: [], error: null, warnings: [], elapsedMs: undefined, rootType: '',
  zoomMode: 'fit', zoom: 1, background: 'checker', sizeMode: 'doc', presetW: 1280, presetH: 720, customW: 800, customH: 600, landscape: true, dpi: 100,
  showHover: true, showBounds: false, showGrid: false, showRulers: false, hoverUid: null, caretUid: null, selectedUid: null, outlineUid: null, splitWidth: 460, notice: null, buildCsproj: null,
}));

export const patchPreview = (p: Partial<PreviewState>): void => usePreview.setState(p);

let inited = false;
/** Reads the “default …” settings once (first time a preview becomes visible). */
export function initPreviewFromSettings(): void {
  if (inited) return;
  inited = true;
  const [w, h] = pvDefaultSize();
  patchPreview({ presetW: w, presetH: h, dpi: pvDefaultDpi(), background: pvDefaultBackground(), showHover: pvDefaultOverlays() });
}

export function buildIndex(elements: ElementInfo[], sourceMap: SourceSpan[]): PreviewIndex {
  const byUid = new Map<string, ElementInfo>();
  for (const e of elements) if (!byUid.has(e.uid)) byUid.set(e.uid, e);
  const spans = new Map<string, SourceSpan>();
  for (const s of sourceMap) if (!spans.has(s.uid)) spans.set(s.uid, s);
  return { byUid, spans, spanList: [...spans.values()] };
}

const before = (l1: number, c1: number, l2: number, c2: number): boolean => l1 < l2 || (l1 === l2 && c1 <= c2);

/** Innermost element whose source span contains the 1-based position (end exclusive). */
export function uidAtPosition(ix: PreviewIndex | null, line: number, col: number): string | null {
  if (!ix) return null;
  let best: SourceSpan | null = null;
  for (const s of ix.spanList) {
    if (!before(s.startLine, s.startCol, line, col) || before(s.endLine, s.endCol, line, col)) continue;
    if (!best || before(best.startLine, best.startCol, s.startLine, s.startCol)) best = s; // later start = more deeply nested
  }
  return best?.uid ?? null;
}

/** Smallest element rectangle containing the DIP point (fallback of the host hit test; used for hover). */
export function uidAtPoint(elements: ElementInfo[], x: number, y: number): { uid: string | null; chain: string[] } {
  const hits = elements.filter((e) => x >= e.x && x < e.x + e.w && y >= e.y && y < e.y + e.h).sort((a, b) => a.w * a.h - b.w * b.h);
  return { uid: hits[0]?.uid ?? null, chain: hits.map((h) => h.uid) };
}

export const elementLabel = (e: ElementInfo | undefined): string => (e ? (e.name ? `${e.type} #${e.name}` : e.type) : '');
