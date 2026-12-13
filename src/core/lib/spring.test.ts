import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  SPRING_PRESETS,
  renderSpringCss,
  springPosition,
  springSettleMs,
  springToLinear,
} from './spring';

describe('spring solver', () => {
  it('starts at 0 and converges to 1 for every preset', () => {
    for (const preset of Object.values(SPRING_PRESETS)) {
      expect(springPosition(preset, 0)).toBe(0);
      expect(springPosition(preset, 5)).toBeCloseTo(1, 4);
    }
  });
  it('snappy overshoots a little, gentle barely does', () => {
    const peak = (p: (typeof SPRING_PRESETS)[keyof typeof SPRING_PRESETS]): number =>
      Math.max(...Array.from({ length: 200 }, (_, i) => springPosition(p, i / 200)));
    expect(peak(SPRING_PRESETS.snappy)).toBeGreaterThan(1.005);
    expect(peak(SPRING_PRESETS.snappy)).toBeLessThan(1.1);
    expect(peak(SPRING_PRESETS.gentle)).toBeLessThan(1.03);
  });
  it('handles critically and over-damped springs', () => {
    expect(springPosition({ stiffness: 100, damping: 20 }, 3)).toBeCloseTo(1, 3);
    expect(springPosition({ stiffness: 100, damping: 40 }, 6)).toBeCloseTo(1, 3);
  });
  it('settles in a sane window and renders a linear() easing', () => {
    for (const preset of Object.values(SPRING_PRESETS)) {
      const ms = springSettleMs(preset);
      expect(ms).toBeGreaterThan(100);
      expect(ms).toBeLessThan(1500);
    }
    const { easing } = springToLinear(SPRING_PRESETS.fluid);
    expect(easing.startsWith('linear(0, ')).toBe(true);
    expect(easing.endsWith(', 1)')).toBe(true);
  });
  it('the committed motion.generated.css is up to date', () => {
    const file = readFileSync(resolve(process.cwd(), 'src/styles/motion.generated.css'), 'utf8');
    expect(file).toBe(renderSpringCss());
  });
});
