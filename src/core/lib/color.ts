/**
 * Colour toolkit: sRGB <-> OKLCH, WCAG contrast, and a cheap dominant-colour estimate used to tint the
 * ambient canvas by the current page. Pure functions; canvas sampling lives in `ui/ambient/`.
 */
export interface Oklch {
  /** 0..1 */
  l: number;
  /** ~0..0.4 */
  c: number;
  /** degrees 0..360 */
  h: number;
}

const toLinear = (v: number): number => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

const fromLinear = (v: number): number => {
  const c = v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;
  return Math.round(Math.min(1, Math.max(0, c)) * 255);
};

export function rgbToOklch(r: number, g: number, b: number): Oklch {
  const lr = toLinear(r);
  const lg = toLinear(g);
  const lb = toLinear(b);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const c = Math.hypot(A, B);
  const h = ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360;
  return { l: L, c, h: c < 1e-4 ? 0 : h };
}

export function oklchToRgb({ l, c, h }: Oklch): [number, number, number] {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const l_ = l + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = l - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = l - 0.0894841775 * a - 1.291485548 * b;
  const L = l_ ** 3;
  const M = m_ ** 3;
  const S = s_ ** 3;
  return [
    fromLinear(4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S),
    fromLinear(-1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S),
    fromLinear(-0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S),
  ];
}

export function oklchCss({ l, c, h }: Oklch, alpha = 1): string {
  const a = alpha === 1 ? '' : ` / ${+alpha.toFixed(3)}`;
  return `oklch(${+l.toFixed(4)} ${+c.toFixed(4)} ${+h.toFixed(2)}${a})`;
}

/** WCAG 2.x relative luminance of an sRGB colour. */
export function relativeLuminance(r: number, g: number, b: number): number {
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export type Rgb = readonly [number, number, number];

export function contrastRgb(a: Rgb, b: Rgb): number {
  const la = relativeLuminance(a[0], a[1], a[2]);
  const lb = relativeLuminance(b[0], b[1], b[2]);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Source-over compositing of `fg` (with alpha) on an opaque `bg`. */
export function compositeOver(fg: Rgb, alpha: number, bg: Rgb): [number, number, number] {
  return [
    Math.round(fg[0] * alpha + bg[0] * (1 - alpha)),
    Math.round(fg[1] * alpha + bg[1] * (1 - alpha)),
    Math.round(fg[2] * alpha + bg[2] * (1 - alpha)),
  ];
}

/**
 * Dominant hue of an RGBA pixel buffer (e.g. a 32x32 canvas). Pixels vote into 24 hue buckets,
 * weighted by chroma and discouraged at extreme lightness; returns null for (near-)grey images so
 * that the ambient canvas keeps the accent instead of tinting towards noise.
 */
export function dominantColor(data: Uint8ClampedArray): Oklch | null {
  const BUCKETS = 24;
  const weight = new Array<number>(BUCKETS).fill(0);
  const sumL = new Array<number>(BUCKETS).fill(0);
  const sumC = new Array<number>(BUCKETS).fill(0);
  const count = new Array<number>(BUCKETS).fill(0);
  for (let i = 0; i + 3 < data.length; i += 4) {
    if ((data[i + 3] ?? 0) < 128) continue;
    const { l, c, h } = rgbToOklch(data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0);
    if (c < 0.03) continue;
    const bucket = Math.min(BUCKETS - 1, Math.floor((h / 360) * BUCKETS));
    const w = c * (1 - Math.abs(l - 0.65));
    weight[bucket] = (weight[bucket] ?? 0) + w;
    sumL[bucket] = (sumL[bucket] ?? 0) + l;
    sumC[bucket] = (sumC[bucket] ?? 0) + c;
    count[bucket] = (count[bucket] ?? 0) + 1;
  }
  let best = -1;
  let bestWeight = 0;
  weight.forEach((w, index) => {
    if (w > bestWeight) {
      bestWeight = w;
      best = index;
    }
  });
  const n = count[best] ?? 0;
  if (best < 0 || n < 3) return null;
  return {
    l: (sumL[best] ?? 0) / n,
    c: (sumC[best] ?? 0) / n,
    h: ((best + 0.5) / BUCKETS) * 360,
  };
}

/** Moves hue `from` towards `to` along the shortest arc; `t` in 0..1. */
export function easeHue(from: number, to: number, t: number): number {
  const delta = ((((to - from) % 360) + 540) % 360) - 180;
  return (from + delta * Math.min(1, Math.max(0, t)) + 360) % 360;
}
