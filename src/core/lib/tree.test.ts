import { describe, expect, it } from 'vitest';
import { makePage } from '@/test/factories';
import {
  buildTreeIndex,
  flattenVisible,
  getAncestors,
  getChildren,
  getDescendants,
  orderForPosition,
  wouldCreateCycle,
} from './tree';

const pages = [
  makePage({ id: 'a', order: 'a' }),
  makePage({ id: 'b', order: 'b' }),
  makePage({ id: 'a1', parentId: 'a', order: 'b' }),
  makePage({ id: 'a2', parentId: 'a', order: 'a' }),
  makePage({ id: 'a2x', parentId: 'a2', order: 'a' }),
  makePage({ id: 'gone', parentId: 'a2x', order: 'a', archivedAt: 5 }),
];

describe('buildTreeIndex', () => {
  it('sorts siblings by order, then id', () => {
    const index = buildTreeIndex(pages);
    expect(getChildren(index, 'a').map((p) => p.id)).toEqual(['a2', 'a1']);
    const tie = buildTreeIndex([
      makePage({ id: 'z', order: 'm' }),
      makePage({ id: 'y', order: 'm' }),
    ]);
    expect(getChildren(tie, null).map((p) => p.id)).toEqual(['y', 'z']);
  });

  it('hides archived pages in live scope but keeps them in all scope', () => {
    expect(buildTreeIndex(pages, 'live').byId.has('gone')).toBe(false);
    expect(buildTreeIndex(pages, 'all').byId.has('gone')).toBe(true);
  });

  it('surfaces orphans at root level instead of losing them', () => {
    const index = buildTreeIndex([makePage({ id: 'o', parentId: 'missing' })]);
    expect(getChildren(index, null).map((p) => p.id)).toEqual(['o']);
  });
});

describe('ancestors / descendants', () => {
  const index = buildTreeIndex(pages);
  it('returns ancestors root-first', () => {
    expect(getAncestors(index, 'a2x').map((p) => p.id)).toEqual(['a', 'a2']);
    expect(getAncestors(index, 'a')).toEqual([]);
  });
  it('returns descendants depth-first in sibling order', () => {
    expect(getDescendants(index, 'a').map((p) => p.id)).toEqual(['a2', 'a2x', 'gone', 'a1']);
  });
  it('terminates on corrupt cyclic data', () => {
    const cyclic = buildTreeIndex([
      makePage({ id: 'x', parentId: 'y' }),
      makePage({ id: 'y', parentId: 'x' }),
    ]);
    expect(getAncestors(cyclic, 'x').length).toBeLessThanOrEqual(1);
    expect(getDescendants(cyclic, 'x').length).toBeLessThanOrEqual(1);
  });
});

describe('wouldCreateCycle', () => {
  const index = buildTreeIndex(pages);
  it('allows moving to root and to unrelated parents', () => {
    expect(wouldCreateCycle(index, 'a', null)).toBe(false);
    expect(wouldCreateCycle(index, 'a1', 'b')).toBe(false);
    expect(wouldCreateCycle(index, 'a2x', 'a')).toBe(false);
  });
  it('rejects moving a page into itself', () => {
    expect(wouldCreateCycle(index, 'a', 'a')).toBe(true);
  });
  it('rejects moving a page into any descendant, direct or deep', () => {
    expect(wouldCreateCycle(index, 'a', 'a1')).toBe(true);
    expect(wouldCreateCycle(index, 'a', 'a2x')).toBe(true);
    expect(wouldCreateCycle(index, 'a2', 'a2x')).toBe(true);
  });
  it('does not loop forever when the data already contains a cycle', () => {
    const cyclic = buildTreeIndex([
      makePage({ id: 'x', parentId: 'y' }),
      makePage({ id: 'y', parentId: 'x' }),
      makePage({ id: 'z' }),
    ]);
    expect(wouldCreateCycle(cyclic, 'z', 'x')).toBe(false);
  });
});

describe('flattenVisible', () => {
  const index = buildTreeIndex(pages, 'live');
  it('lists only roots when nothing is expanded', () => {
    const flat = flattenVisible(index, () => false);
    expect(flat.map((n) => n.page.id)).toEqual(['a', 'b']);
    expect(flat[0]).toMatchObject({ hasChildren: true, expanded: false, depth: 0 });
  });
  it('lists expanded branches with depth and set metadata', () => {
    const open = new Set(['a', 'a2']);
    const flat = flattenVisible(index, (id) => open.has(id));
    expect(flat.map((n) => [n.page.id, n.depth])).toEqual([
      ['a', 0],
      ['a2', 1],
      ['a2x', 2],
      ['a1', 1],
      ['b', 0],
    ]);
    const a1 = flat.find((n) => n.page.id === 'a1');
    expect(a1).toMatchObject({ posInSet: 2, setSize: 2, parentId: 'a' });
  });
  it('never marks a leaf as expanded', () => {
    const flat = flattenVisible(index, () => true);
    expect(flat.find((n) => n.page.id === 'b')?.expanded).toBe(false);
  });
});

describe('orderForPosition', () => {
  const siblings = [makePage({ id: '1', order: 'a' }), makePage({ id: '2', order: 'c' })];
  it('places at start, middle, end and clamps out-of-range positions', () => {
    expect(orderForPosition(siblings, 0) < 'a').toBe(true);
    const mid = orderForPosition(siblings, 1);
    expect(mid > 'a' && mid < 'c').toBe(true);
    expect(orderForPosition(siblings, 2) > 'c').toBe(true);
    expect(orderForPosition(siblings, 99) > 'c').toBe(true);
    expect(orderForPosition(siblings, -5) < 'a').toBe(true);
  });
  it('works for an empty sibling list', () => {
    expect(orderForPosition([], 0).length).toBeGreaterThan(0);
  });
});
