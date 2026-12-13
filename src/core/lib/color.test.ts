import { describe, expect, it } from 'vitest';
import {
  compositeOver,
  contrastRgb,
  dominantColor,
  easeHue,
  oklchCss,
  oklchToRgb,
  relativeLuminance,
  rgbToOklch,
} from './color';

describe('colour toolkit', () => {
  it('round-trips sRGB through OKLCH', () => {
    for (const rgb of [
      [255, 0, 0],
      [20, 120, 220],
      [250, 250, 250],
      [0, 0, 0],
    ] as const) {
      const back = oklchToRgb(rgbToOklch(rgb[0], rgb[1], rgb[2]));
      rgb.forEach((v, i) => expect(Math.abs(v - (back[i] ?? 0))).toBeLessThanOrEqual(1));
    }
  });
  it('matches known WCAG ratios', () => {
    expect(contrastRgb([0, 0, 0], [255, 255, 255])).toBeCloseTo(21, 1);
    expect(contrastRgb([119, 119, 119], [255, 255, 255])).toBeCloseTo(4.48, 1);
    expect(relativeLuminance(255, 255, 255)).toBeCloseTo(1, 5);
  });
  it('composites with alpha', () => {
    expect(compositeOver([0, 0, 0], 0.5, [255, 255, 255])).toEqual([128, 128, 128]);
    expect(compositeOver([10, 20, 30], 1, [255, 255, 255])).toEqual([10, 20, 30]);
  });
  it('formats oklch()', () => {
    expect(oklchCss({ l: 0.5, c: 0.1, h: 200 })).toBe('oklch(0.5 0.1 200)');
    expect(oklchCss({ l: 0.5, c: 0.1, h: 200 }, 0.4)).toBe('oklch(0.5 0.1 200 / 0.4)');
  });
  it('finds the dominant hue, ignores grey', () => {
    const blue = new Uint8ClampedArray(32 * 32 * 4);
    for (let i = 0; i < blue.length; i += 4) {
      blue.set([30, 90, 220, 255], i);
    }
    const dom = dominantColor(blue);
    expect(dom).not.toBeNull();
    expect(dom?.h).toBeGreaterThan(240);
    expect(dom?.h).toBeLessThan(285);
    const grey = new Uint8ClampedArray(64 * 4).fill(128);
    expect(dominantColor(grey)).toBeNull();
    expect(dominantColor(new Uint8ClampedArray(0))).toBeNull();
  });
  it('eases hue along the shortest arc', () => {
    expect(easeHue(350, 10, 0.5)).toBeCloseTo(0, 5);
    expect(easeHue(10, 350, 0.5)).toBeCloseTo(0, 5);
    expect(easeHue(100, 200, 1)).toBeCloseTo(200, 5);
    expect(easeHue(100, 200, 0)).toBeCloseTo(100, 5);
  });
});
