/**
 * Glass capability tiers (ADR-0008). Pure TypeScript: the DOM probes live in `ui/glass/`, they only
 * produce a `GlassEnv`; every decision is made here so that each branch is unit-testable.
 *
 *   full:    blur + saturation + SVG refraction (Chromium only) + specular highlight + ambient backdrop
 *   reduced: blur + saturation + static rim light, higher-opacity tint, no refraction, no pointer light
 *   off:     solid surfaces (opaque tokens); shadows and rim are kept so the hierarchy survives
 */
export type GlassMode = 'full' | 'reduced' | 'off';
export type GlassPreference = 'auto' | GlassMode;

export const GLASS_PREFERENCES: readonly GlassPreference[] = ['auto', 'full', 'reduced', 'off'];

/** Everything the resolver needs to know about the platform, gathered once by `ui/glass/env.ts`. */
export interface GlassEnv {
  /** `(forced-colors: active)`, e.g. Windows High Contrast. */
  forcedColors: boolean;
  /** `(prefers-reduced-transparency: reduce)`; false where the media feature does not exist. */
  reducedTransparency: boolean;
  /** `(prefers-contrast: more)`. */
  prefersContrastMore: boolean;
  /** `CSS.supports('backdrop-filter', 'blur(1px)')` (or the -webkit- prefix). */
  backdropFilter: boolean;
  /** Result of the rendered SVG-in-backdrop-filter probe (Chromium / WebView2 only). */
  svgBackdropFilter: boolean;
}

const RANK: Record<GlassMode, number> = { off: 0, reduced: 1, full: 2 };

export function isGlassPreference(value: unknown): value is GlassPreference {
  return typeof value === 'string' && (GLASS_PREFERENCES as readonly string[]).includes(value);
}

export function parseGlassPreference(value: unknown): GlassPreference {
  return isGlassPreference(value) ? value : 'auto';
}

/** The lower of two tiers. */
export function minMode(a: GlassMode, b: GlassMode): GlassMode {
  return RANK[a] <= RANK[b] ? a : b;
}

/** One tier down (`off` stays `off`). Used by the performance guard. */
export function downgrade(mode: GlassMode): GlassMode {
  return mode === 'full' ? 'reduced' : 'off';
}

/**
 * Resolution order for `auto` (documented in ADR-0008, tested branch by branch):
 *  1. forced-colors            -> off      (system colours, no custom tint)
 *  2. reduced transparency     -> off
 *  3. prefers-contrast: more   -> reduced
 *  4. no backdrop-filter       -> off
 *  5. SVG backdrop probe       -> full, otherwise reduced
 */
export function resolveAuto(env: GlassEnv): GlassMode {
  if (env.forcedColors) return 'off';
  if (env.reducedTransparency) return 'off';
  if (env.prefersContrastMore) return 'reduced';
  if (!env.backdropFilter) return 'off';
  return env.svgBackdropFilter ? 'full' : 'reduced';
}

/**
 * Final tier. An explicit user choice overrides the *preference-type* signals (reduced transparency,
 * high contrast), but never the hard ones: forced-colors is an accessibility mode that must win, and
 * without `backdrop-filter` there is nothing to render. `cap` is the performance guard's ceiling and
 * only applies to `auto` (a deliberate user choice is never silently overridden).
 */
export function resolveGlassMode(
  preference: GlassPreference,
  env: GlassEnv,
  cap: GlassMode = 'full',
): GlassMode {
  if (env.forcedColors) return 'off';
  if (preference === 'auto') return minMode(resolveAuto(env), cap);
  if (!env.backdropFilter) return 'off';
  return preference;
}

/** Refraction needs the full tier AND a browser that renders SVG filters inside `backdrop-filter`. */
export function lensEnabled(mode: GlassMode, env: GlassEnv): boolean {
  return mode === 'full' && env.svgBackdropFilter;
}

/* ------------------------------ runtime performance guard ------------------------------ */

/** p95 frame time above this (ms) with glass on counts as a bad window (just over 45 fps). */
export const PERF_P95_LIMIT_MS = 22;
/** Frames per measurement window. */
export const PERF_WINDOW_FRAMES = 120;
/** Consecutive bad windows required before downgrading: hysteresis against a single hiccup. */
export const PERF_BAD_WINDOWS_REQUIRED = 2;

export function percentile(samples: readonly number[], p: number): number {
  if (samples.length === 0) return 0;
  const sorted = [...samples].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1));
  return sorted[index] ?? 0;
}

export interface PerfGuardState {
  badWindows: number;
  /** Once per session: after a downgrade the guard is spent and never flaps back up or down again. */
  spent: boolean;
}

export const INITIAL_PERF_GUARD: PerfGuardState = { badWindows: 0, spent: false };

export interface PerfVerdict {
  state: PerfGuardState;
  downgrade: boolean;
}

/** Feeds one full window of frame times (ms). `mode` is the tier currently on screen. */
export function evaluatePerfWindow(
  state: PerfGuardState,
  frameTimes: readonly number[],
  mode: GlassMode,
): PerfVerdict {
  if (state.spent || mode === 'off' || frameTimes.length < PERF_WINDOW_FRAMES / 2) {
    return { state, downgrade: false };
  }
  if (percentile(frameTimes, 0.95) <= PERF_P95_LIMIT_MS) {
    return { state: { ...state, badWindows: 0 }, downgrade: false };
  }
  const badWindows = state.badWindows + 1;
  if (badWindows >= PERF_BAD_WINDOWS_REQUIRED) {
    return { state: { badWindows: 0, spent: true }, downgrade: true };
  }
  return { state: { ...state, badWindows }, downgrade: false };
}

/* ------------------------------ refraction map geometry ------------------------------ */

export const LENS_BUCKET_PX = 8;

/** Sizes are quantised (rounded UP) so that resizing never creates thousands of filters. */
export function quantizeLensSize(px: number): number {
  return Math.max(LENS_BUCKET_PX, Math.ceil(px / LENS_BUCKET_PX) * LENS_BUCKET_PX);
}

export interface LensSpec {
  width: number;
  height: number;
  radius: number;
}

export function lensSpec(width: number, height: number, radius: number): LensSpec {
  const w = quantizeLensSize(width);
  const h = quantizeLensSize(height);
  // Radius buckets of 4px, never larger than half the short side (a pill).
  const r = Math.min(Math.round(Math.max(0, radius) / 4) * 4, Math.floor(Math.min(w, h) / 2));
  return { width: w, height: h, radius: r };
}

export function lensId(spec: LensSpec): string {
  return `daftar-lens-${spec.width}x${spec.height}-${spec.radius}`;
}

/** Rim depth (px): how far in from the edge the refraction reaches. Zero in the centre. */
export function lensRimDepth(spec: LensSpec): number {
  const short = Math.min(spec.width, spec.height);
  return Math.max(6, Math.min(short / 2 - 1, Math.round(Math.max(spec.radius * 0.9, 12))));
}

/** Displacement-map gradient stops: fraction of rim depth -> channel value (128 = no shift). */
const RIM_PROFILE: ReadonlyArray<readonly [number, number]> = [
  [0, 255],
  [0.3, 188],
  [0.6, 146],
  [1, 128],
];

/**
 * SVG document used as the `feImage` displacement map. R encodes X shift, G encodes Y shift
 * (128 = none). Two additive layers (screen blend) so the corner regions combine both axes.
 * Strongest at the rim, exactly neutral in the centre: only the edge bends light, like a lens.
 */
export function lensMapSvg(spec: LensSpec): string {
  const { width: w, height: h } = spec;
  const depth = lensRimDepth(spec);
  const fx = Math.min(0.5, depth / w);
  const fy = Math.min(0.5, depth / h);
  const stops = (axis: 'r' | 'g', f: number): string => {
    const channel = (v: number): string => (axis === 'r' ? `rgb(${v},0,0)` : `rgb(0,${v},0)`);
    const lead = RIM_PROFILE.map(
      ([at, v]) => `<stop offset="${+(at * f).toFixed(4)}" stop-color="${channel(v)}"/>`,
    ).join('');
    const trail = [...RIM_PROFILE]
      .reverse()
      .map(
        ([at, v]) =>
          `<stop offset="${+(1 - at * f).toFixed(4)}" stop-color="${channel(256 - v)}"/>`,
      )
      .join('');
    return lead + trail;
  };
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
    `<defs>` +
    `<linearGradient id="x" x1="0" y1="0" x2="1" y2="0">${stops('r', fx)}</linearGradient>` +
    `<linearGradient id="y" x1="0" y1="0" x2="0" y2="1">${stops('g', fy)}</linearGradient>` +
    `</defs>` +
    `<rect width="${w}" height="${h}" fill="rgb(0,0,128)"/>` +
    `<rect width="${w}" height="${h}" fill="url(#x)" style="mix-blend-mode:screen"/>` +
    `<rect width="${w}" height="${h}" fill="url(#y)" style="mix-blend-mode:screen"/>` +
    `</svg>`
  );
}

/** Displacement strength in px (kept inside the 6-14px window: refined, never a lens-flare demo). */
export const LENS_SCALE = 10;
