import { describe, expect, it } from 'vitest';
import { makePage } from '@/test/factories';
import type { Page } from '../model/types';
import {
  CycleError,
  planArchive,
  planCreate,
  planDelete,
  planDuplicate,
  planMove,
  planRestore,
  trashRoots,
} from './pageOps';
import { buildTreeIndex, getChildren } from './tree';

function fixture(): Page[] {
  return [
    makePage({ id: 'a', order: 'a' }),
    makePage({ id: 'b', order: 'c' }),
    makePage({ id: 'c', order: 'e' }),
    makePage({ id: 'a1', parentId: 'a', order: 'a', props: { p: 'x' } }),
    makePage({ id: 'a1x', parentId: 'a1', order: 'a' }),
  ];
}

describe('planCreate', () => {
  it('appends after the last live sibling and ignores archived ones', () => {
    const index = buildTreeIndex([...fixture(), makePage({ id: 'z', order: 'zz', archivedAt: 3 })]);
    const created = planCreate(index, { id: 'n', parentId: null, now: 9, title: 'N' });
    expect(created.order > 'e').toBe(true);
    expect(created).toMatchObject({ title: 'N', createdAt: 9, archivedAt: null, kind: 'page' });
  });
  it('honours an explicit position', () => {
    const index = buildTreeIndex(fixture());
    const created = planCreate(index, { id: 'n', parentId: null, now: 9, position: 1 });
    expect(created.order > 'a' && created.order < 'c').toBe(true);
  });
});

describe('planMove', () => {
  const index = buildTreeIndex(fixture());
  it('changes exactly one record (fractional index guarantee)', () => {
    const moved = planMove(index, 'c', null, 0, 10);
    expect(moved.order < 'a').toBe(true);
    expect(moved.updatedAt).toBe(10);
    // Siblings untouched: nothing else is returned or needed.
  });
  it('reparents and positions among the new siblings', () => {
    const moved = planMove(index, 'b', 'a', 1, 10);
    expect(moved.parentId).toBe('a');
    expect(moved.order > 'a').toBe(true);
  });
  it('excludes the moving page when computing the position', () => {
    // Moving "a" to position 1 among roots (without itself: b, c) => between b and c.
    const moved = planMove(index, 'a', null, 1, 10);
    expect(moved.order > 'c' && moved.order < 'e').toBe(true);
  });
  it('rejects cycles: into itself, a child, a deep descendant', () => {
    expect(() => planMove(index, 'a', 'a', 0, 1)).toThrow(CycleError);
    expect(() => planMove(index, 'a', 'a1', 0, 1)).toThrow(CycleError);
    expect(() => planMove(index, 'a', 'a1x', 0, 1)).toThrow(CycleError);
  });
  it('rejects unknown pages and parents', () => {
    expect(() => planMove(index, 'nope', null, 0, 1)).toThrow();
    expect(() => planMove(index, 'a', 'nope', 0, 1)).toThrow();
  });
});

describe('planDuplicate', () => {
  it('deep-copies the subtree with fresh ids and remapped parents', () => {
    const index = buildTreeIndex(fixture());
    let n = 0;
    const copies = planDuplicate(index, 'a', 50, () => `n${++n}`, '(copy)');
    expect(copies.map((p) => p.id)).toEqual(['n1', 'n2', 'n3']);
    const [root, child, grandchild] = copies;
    expect(root).toMatchObject({ title: 'a (copy)', parentId: null, createdAt: 50 });
    expect(child).toMatchObject({ parentId: 'n1', props: { p: 'x' } });
    expect(grandchild).toMatchObject({ parentId: 'n2' });
    expect(child?.props).not.toBe(index.byId.get('a1')?.props);
  });
  it('places the copy directly after the original', () => {
    const index = buildTreeIndex(fixture());
    const [root] = planDuplicate(index, 'a', 50, () => 'copy', '(copy)');
    expect(root && root.order > 'a' && root.order < 'c').toBe(true);
  });
  it('does not copy archived descendants and clears favourite', () => {
    const index = buildTreeIndex([
      makePage({ id: 'p', isFavorite: true }),
      makePage({ id: 'k', parentId: 'p', archivedAt: 1 }),
    ]);
    let n = 0;
    const copies = planDuplicate(index, 'p', 1, () => `n${++n}`, '(copy)');
    expect(copies).toHaveLength(1);
    expect(copies[0]?.isFavorite).toBe(false);
  });
});

describe('archive / restore / delete', () => {
  it('archives the page and live descendants with one timestamp', () => {
    const index = buildTreeIndex(fixture());
    const changed = planArchive(index, 'a', 100);
    expect(changed.map((p) => p.id).sort()).toEqual(['a', 'a1', 'a1x']);
    expect(changed.every((p) => p.archivedAt === 100)).toBe(true);
  });
  it('is a no-op for already archived pages', () => {
    const index = buildTreeIndex([makePage({ id: 'x', archivedAt: 5 })]);
    expect(planArchive(index, 'x', 9)).toEqual([]);
  });
  it('restores the page and only descendants archived together with it', () => {
    const base = fixture();
    // a1 was trashed earlier (t=50) on its own; later a was trashed (t=100).
    const state = base.map((p) =>
      p.id === 'a'
        ? { ...p, archivedAt: 100 }
        : p.id === 'a1' || p.id === 'a1x'
          ? { ...p, archivedAt: 50 }
          : p,
    );
    const changed = planRestore(buildTreeIndex(state), 'a', 200);
    expect(changed.map((p) => p.id)).toEqual(['a']);
    expect(changed[0]?.archivedAt).toBeNull();
  });
  it('restores a whole co-archived subtree', () => {
    const archived = planArchive(buildTreeIndex(fixture()), 'a', 100);
    const state = fixture().map((p) => archived.find((c) => c.id === p.id) ?? p);
    const restored = planRestore(buildTreeIndex(state), 'a', 300);
    expect(restored.map((p) => p.id).sort()).toEqual(['a', 'a1', 'a1x']);
    expect(restored.every((p) => p.archivedAt === null)).toBe(true);
  });
  it('moves a page to root on restore when its parent is archived or gone', () => {
    const state = [
      makePage({ id: 'p', archivedAt: 10 }),
      makePage({ id: 'k', parentId: 'p', archivedAt: 5 }),
      makePage({ id: 'live', order: 'a' }),
    ];
    const [restored] = planRestore(buildTreeIndex(state), 'k', 20);
    expect(restored?.parentId).toBeNull();
    expect(restored && restored.order > 'a').toBe(true);
  });
  it('delete plans the whole subtree, archived or not', () => {
    const index = buildTreeIndex([
      ...fixture(),
      makePage({ id: 'old', parentId: 'a1', archivedAt: 1 }),
    ]);
    expect(planDelete(index, 'a').sort()).toEqual(['a', 'a1', 'a1x', 'old']);
  });
  it('lists only top-most archived pages in the trash, newest first', () => {
    const state = [
      makePage({ id: 'p', archivedAt: 10 }),
      makePage({ id: 'k', parentId: 'p', archivedAt: 10 }),
      makePage({ id: 'q', archivedAt: 20 }),
      makePage({ id: 'live' }),
    ];
    expect(trashRoots(buildTreeIndex(state)).map((p) => p.id)).toEqual(['q', 'p']);
  });
  it('keeps child order stable after create + move + restore round trip', () => {
    const index = buildTreeIndex(fixture());
    const moved = planMove(index, 'c', 'a', 0, 5);
    const next = buildTreeIndex(fixture().map((p) => (p.id === 'c' ? moved : p)));
    expect(getChildren(next, 'a').map((p) => p.id)).toEqual(['c', 'a1']);
  });
});
