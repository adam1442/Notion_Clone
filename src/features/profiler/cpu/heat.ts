/** Heat colours and contrast maths for the CPU views (pure; the colours themselves live in CSS as `--prof-*`). */

export type HeatLevel = 0 | 1 | 2 | 3 | 4;

/** 0 = barely visible … 4 = dominant. The level is also written as text/aria so colour is never the only signal. */
export function heatLevel(percent: number): HeatLevel {
  if (!(percent > 0)) return 0;
  return percent < 1 ? 0 : percent < 5 ? 1 : percent < 15 ? 2 : percent < 35 ? 3 : 4;
}

/** Bar width in %, clamped; any non-zero value stays visible (2 %). */
export function barWidth(percent: number): number {
  if (!(percent > 0)) return 0;
  return Math.min(100, Math.max(2, percent));
}

export const HEAT_WORD: Record<HeatLevel, string> = { 0: 'minor', 1: 'small', 2: 'noticeable', 3: 'large', 4: 'dominant' };

export function parseColor(input: string): [number, number, number] | null {
  const s = input.trim();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s);
  if (hex) {
    const h = hex[1]!.length === 3 ? hex[1]!.split('').map((c) => c + c).join('') : hex[1]!;
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  const rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(s);
  return rgb ? [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])] : null;
}

/** WCAG relative luminance. */
export function luminance([r, g, b]: [number, number, number]): number {
  const lin = (v: number): number => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrastRatio(a: [number, number, number], b: [number, number, number]): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

const BLACK: [number, number, number] = [0, 0, 0];
const WHITE: [number, number, number] = [255, 255, 255];

/** Black or white text, whichever reads better on `background` (falls back to dark text for an unknown colour). */
export function textOn(background: string): '#000000' | '#ffffff' {
  const rgb = parseColor(background);
  if (!rgb) return '#000000';
  return contrastRatio(rgb, WHITE) >= contrastRatio(rgb, BLACK) ? '#ffffff' : '#000000';
}
