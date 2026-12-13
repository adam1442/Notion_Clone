import { describe, expect, it } from 'vitest';
import { generateKeyBetween, generateNKeysBetween, isValidKey } from './fractionalIndex';

describe('generateKeyBetween', () => {
  it('creates a first key in the middle of the range', () => {
    const key = generateKeyBetween(null, null);
    expect(isValidKey(key)).toBe(true);
  });

  it('generates keys strictly between neighbours', () => {
    const a = generateKeyBetween(null, null);
    const c = generateKeyBetween(a, null);
    const b = generateKeyBetween(a, c);
    expect(a < b && b < c).toBe(true);
  });

  it('appends after the last key and prepends before the first', () => {
    const mid = generateKeyBetween(null, null);
    expect(generateKeyBetween(mid, null) > mid).toBe(true);
    expect(generateKeyBetween(null, mid) < mid).toBe(true);
  });

  it('never produces keys ending in the zero digit', () => {
    let lo: string | null = null;
    const hi = generateKeyBetween(null, null);
    for (let i = 0; i < 200; i++) {
      const key: string = generateKeyBetween(lo, hi);
      expect(isValidKey(key)).toBe(true);
      lo = key;
    }
  });

  it('keeps working when inserting repeatedly at the same spot (deep nesting)', () => {
    const a = generateKeyBetween(null, null);
    let b = generateKeyBetween(a, null);
    for (let i = 0; i < 500; i++) {
      const mid = generateKeyBetween(a, b);
      expect(a < mid && mid < b).toBe(true);
      b = mid;
    }
  });

  it('keeps working when always appending / always prepending', () => {
    let last: string | null = null;
    for (let i = 0; i < 300; i++) {
      const next: string = generateKeyBetween(last, null);
      if (last !== null) expect(next > last).toBe(true);
      last = next;
    }
    let first: string | null = null;
    for (let i = 0; i < 300; i++) {
      const next: string = generateKeyBetween(null, first);
      if (first !== null) expect(next < first).toBe(true);
      first = next;
    }
  });

  it('rejects inverted, equal and malformed bounds', () => {
    expect(() => generateKeyBetween('b', 'a')).toThrow();
    expect(() => generateKeyBetween('a', 'a')).toThrow();
    expect(() => generateKeyBetween('a0', null)).toThrow();
    expect(() => generateKeyBetween('a-', null)).toThrow();
  });

  it('survives randomised insertion and keeps a total order', () => {
    // Deterministic LCG so a failure is reproducible.
    let seed = 42;
    const rand = (n: number): number => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed % n;
    };
    const keys: string[] = [];
    for (let i = 0; i < 400; i++) {
      const at = rand(keys.length + 1);
      const key = generateKeyBetween(keys[at - 1] ?? null, keys[at] ?? null);
      keys.splice(at, 0, key);
    }
    expect([...keys].sort()).toEqual(keys);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('generateNKeysBetween', () => {
  it('returns ascending unique keys inside the bounds', () => {
    const lo = generateKeyBetween(null, null);
    const hi = generateKeyBetween(lo, null);
    const keys = generateNKeysBetween(lo, hi, 25);
    expect(keys).toHaveLength(25);
    expect([...keys].sort()).toEqual(keys);
    expect(keys.every((k) => k > lo && k < hi)).toBe(true);
  });
});
