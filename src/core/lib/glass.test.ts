import { describe, expect, it } from 'vitest';
import {
  INITIAL_PERF_GUARD,
  PERF_P95_LIMIT_MS,
  PERF_WINDOW_FRAMES,
  downgrade,
  evaluatePerfWindow,
  lensEnabled,
  lensId,
  lensMapSvg,
  lensRimDepth,
  lensSpec,
  minMode,
  parseGlassPreference,
  percentile,
  quantizeLensSize,
  resolveAuto,
  resolveGlassMode,
  type GlassEnv,
} from './glass';

const capable: GlassEnv = {
  forcedColors: false,
  reducedTransparency: false,
  prefersContrastMore: false,
  backdropFilter: true,
  svgBackdropFilter: true,
};
const env = (patch: Partial<GlassEnv>): GlassEnv => ({ ...capable, ...patch });

describe('resolveAuto: every branch of the documented order', () => {
  it('forced-colors -> off, even when everything else is capable', () => {
    expect(resolveAuto(env({ forcedColors: true }))).toBe('off');
  });
  it('reduced transparency -> off', () => {
    expect(resolveAuto(env({ reducedTransparency: true }))).toBe('off');
  });
  it('prefers-contrast: more -> reduced', () => {
    expect(resolveAuto(env({ prefersContrastMore: true }))).toBe('reduced');
  });
  it('reduced transparency beats prefers-contrast', () => {
    expect(resolveAuto(env({ prefersContrastMore: true, reducedTransparency: true }))).toBe('off');
  });
  it('no backdrop-filter -> off', () => {
    expect(resolveAuto(env({ backdropFilter: false, svgBackdropFilter: false }))).toBe('off');
  });
  it('probe passes -> full', () => {
    expect(resolveAuto(capable)).toBe('full');
  });
  it('probe fails (Safari/Firefox) -> reduced', () => {
    expect(resolveAuto(env({ svgBackdropFilter: false }))).toBe('reduced');
  });
});

describe('resolveGlassMode', () => {
  it('auto follows resolveAuto and the performance cap', () => {
    expect(resolveGlassMode('auto', capable)).toBe('full');
    expect(resolveGlassMode('auto', capable, 'reduced')).toBe('reduced');
    expect(resolveGlassMode('auto', capable, 'off')).toBe('off');
    expect(resolveGlassMode('auto', env({ svgBackdropFilter: false }), 'full')).toBe('reduced');
  });
  it('an explicit choice overrides soft signals and the perf cap', () => {
    expect(resolveGlassMode('full', env({ reducedTransparency: true }), 'off')).toBe('full');
    expect(resolveGlassMode('reduced', env({ prefersContrastMore: true }))).toBe('reduced');
    expect(resolveGlassMode('off', capable)).toBe('off');
  });
  it('forced-colors always wins, explicit or not', () => {
    for (const pref of ['auto', 'full', 'reduced', 'off'] as const) {
      expect(resolveGlassMode(pref, env({ forcedColors: true }))).toBe('off');
    }
  });
  it('without backdrop-filter an explicit choice clamps to off', () => {
    expect(resolveGlassMode('full', env({ backdropFilter: false }))).toBe('off');
  });
  it('lens only in full + probe', () => {
    expect(lensEnabled('full', capable)).toBe(true);
    expect(lensEnabled('full', env({ svgBackdropFilter: false }))).toBe(false);
    expect(lensEnabled('reduced', capable)).toBe(false);
  });
});

describe('helpers', () => {
  it('parses preferences defensively', () => {
    expect(parseGlassPreference('full')).toBe('full');
    expect(parseGlassPreference('nope')).toBe('auto');
    expect(parseGlassPreference(null)).toBe('auto');
  });
  it('minMode / downgrade', () => {
    expect(minMode('full', 'reduced')).toBe('reduced');
    expect(minMode('off', 'full')).toBe('off');
    expect(downgrade('full')).toBe('reduced');
    expect(downgrade('reduced')).toBe('off');
    expect(downgrade('off')).toBe('off');
  });
  it('percentile', () => {
    expect(percentile([], 0.95)).toBe(0);
    expect(percentile([5], 0.95)).toBe(5);
    const hundred = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(percentile(hundred, 0.95)).toBe(95);
    expect(percentile(hundred, 0.5)).toBe(50);
  });
});

describe('performance guard', () => {
  const good = Array.from({ length: PERF_WINDOW_FRAMES }, () => 8);
  const bad = Array.from({ length: PERF_WINDOW_FRAMES }, () => PERF_P95_LIMIT_MS + 8);

  it('never reacts to a healthy window', () => {
    const verdict = evaluatePerfWindow(INITIAL_PERF_GUARD, good, 'full');
    expect(verdict.downgrade).toBe(false);
    expect(verdict.state.badWindows).toBe(0);
  });
  it('needs two consecutive bad windows (hysteresis)', () => {
    const first = evaluatePerfWindow(INITIAL_PERF_GUARD, bad, 'full');
    expect(first.downgrade).toBe(false);
    expect(first.state.badWindows).toBe(1);
    const second = evaluatePerfWindow(first.state, bad, 'full');
    expect(second.downgrade).toBe(true);
    expect(second.state.spent).toBe(true);
  });
  it('a good window in between resets the streak', () => {
    const first = evaluatePerfWindow(INITIAL_PERF_GUARD, bad, 'full');
    const reset = evaluatePerfWindow(first.state, good, 'full');
    expect(reset.state.badWindows).toBe(0);
    expect(evaluatePerfWindow(reset.state, bad, 'full').downgrade).toBe(false);
  });
  it('is once per session and never flaps', () => {
    const spent = { badWindows: 0, spent: true };
    expect(evaluatePerfWindow(spent, bad, 'reduced').downgrade).toBe(false);
  });
  it('ignores mode off and tiny windows', () => {
    expect(evaluatePerfWindow(INITIAL_PERF_GUARD, bad, 'off').downgrade).toBe(false);
    expect(evaluatePerfWindow(INITIAL_PERF_GUARD, [100, 100], 'full').downgrade).toBe(false);
  });
});

describe('refraction geometry', () => {
  it('quantises sizes up to 8px buckets', () => {
    expect(quantizeLensSize(1)).toBe(8);
    expect(quantizeLensSize(8)).toBe(8);
    expect(quantizeLensSize(9)).toBe(16);
    expect(quantizeLensSize(301)).toBe(304);
  });
  it('quantises radius and caps it to a pill', () => {
    expect(lensSpec(300, 200, 18)).toEqual({ width: 304, height: 200, radius: 20 });
    expect(lensSpec(100, 30, 999).radius).toBeLessThanOrEqual(16);
  });
  it('nearby sizes share one filter id', () => {
    expect(lensId(lensSpec(301, 200, 18))).toBe(lensId(lensSpec(304, 199, 18)));
    expect(lensId(lensSpec(301, 200, 18))).toBe('daftar-lens-304x200-20');
  });
  it('rim depth stays inside the element', () => {
    const spec = lensSpec(40, 20, 10);
    expect(lensRimDepth(spec)).toBeLessThan(Math.min(spec.width, spec.height) / 2);
  });
  it('map is neutral-centred and strongest at the rim', () => {
    const svg = lensMapSvg(lensSpec(300, 200, 18));
    expect(svg).toContain('<linearGradient id="x"');
    expect(svg).toContain('rgb(255,0,0)'); // rim, X axis
    expect(svg).toContain('rgb(128,0,0)'); // neutral
    expect(svg).toContain('rgb(1,0,0)'); // opposite rim
    expect(svg).toContain('mix-blend-mode:screen');
  });
});
