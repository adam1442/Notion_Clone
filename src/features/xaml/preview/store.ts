import type { ElementInfo, SourceSpan } from './protocol';

/**
 * Pure helpers + shared types of the preview (W4: the old global `usePreview` singleton is gone — every file has its own session,
 * see `sessions.ts` / `manager.ts`).
 */
export type { ZoomMode, SizeMode } from './viewPrefs';
export type { PreviewImage } from './imageBudget';
export type PreviewStatus = 'idle' | 'rendering' | 'ok' | 'error' | 'offline';
export interface PreviewIndex { byUid: Map<string, ElementInfo>; spans: Map<string, SourceSpan>; spanList: SourceSpan[] }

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

/** Smallest element rectangle containing the DIP point (fallback of the host hit test; used for hover). `chain` = innermost first. */
export function uidAtPoint(elements: ElementInfo[], x: number, y: number): { uid: string | null; chain: string[] } {
  const hits = elements.filter((e) => x >= e.x && x < e.x + e.w && y >= e.y && y < e.y + e.h).sort((a, b) => a.w * a.h - b.w * b.h);
  return { uid: hits[0]?.uid ?? null, chain: hits.map((h) => h.uid) };
}

/** The element `uidAtPoint` would put first, found in one pass without building the chain (hover runs on every frame). */
export function smallestAt(elements: ElementInfo[], x: number, y: number): string | null {
  let uid: string | null = null;
  let area = Infinity;
  for (const e of elements) {
    if (x < e.x || x >= e.x + e.w || y < e.y || y >= e.y + e.h) continue;
    const a = e.w * e.h;
    if (a < area) { area = a; uid = e.uid; }
  }
  return uid;
}

export const elementLabel = (e: ElementInfo | undefined): string => (e ? (e.name ? `${e.type} #${e.name}` : e.type) : '');

/** Tab cycles through the elements stacked under the click point: next uid after `current` in the chain (wraps). */
export function nextInChain(chain: string[], current: string | null, back = false): string | null {
  if (!chain.length) return null;
  const i = current ? chain.indexOf(current) : -1;
  if (i < 0) return chain[0];
  return chain[(i + (back ? chain.length - 1 : 1)) % chain.length];
}

/** A warning that carries a position (`line 12, column 5` / `(12,5)`) links to it. Warnings never turn into an error card. */
export function warningPosition(w: string): { line: number; col: number } | null {
  const m = /(?:line\s+|\()(\d+)(?:[,:]\s*(?:col(?:umn)?\s*)?(\d+))?/i.exec(w);
  return m ? { line: Number(m[1]), col: m[2] ? Number(m[2]) : 1 } : null;
}
