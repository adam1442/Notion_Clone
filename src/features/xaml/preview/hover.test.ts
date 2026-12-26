import { describe, expect, it, vi } from 'vitest';
import { frameThrottle } from './frameThrottle';
import { smallestAt, uidAtPoint } from './store';

const el = (uid: string, x: number, y: number, w: number, h: number) => ({ uid, type: 'T', x, y, w, h });

describe('hover', () => {
  it('finds the same element as the full chain, ties included', () => {
    const list = [el('root', 0, 0, 100, 100), el('a', 10, 10, 20, 20), el('b', 10, 10, 20, 20), el('c', 50, 50, 10, 10)];
    for (const [x, y] of [[15, 15], [55, 55], [5, 5], [200, 0], [30, 30]]) expect(smallestAt(list, x!, y!)).toBe(uidAtPoint(list, x!, y!).uid);
  });

  it('runs once per frame with the latest pointer position, and not after cancel', () => {
    const frames: (() => void)[] = [];
    const fn = vi.fn();
    const t = frameThrottle<number>(fn, (cb) => frames.push(cb), () => frames.pop());
    t(1); t(2); t(3);
    expect(frames).toHaveLength(1);
    frames.shift()!();
    expect(fn.mock.calls).toEqual([[3]]);
    t(4);
    t.cancel();
    expect(frames).toHaveLength(0);
  });
});
