import { describe, expect, it } from 'vitest';
import { makePage } from '@/test/factories';
import { searchPages } from './pageSearch';

const pages = Object.fromEntries(
  [
    makePage({ id: 'a', title: 'یادداشت‌های جلسه', updatedAt: 3 }),
    makePage({ id: 'b', title: 'Meeting notes', updatedAt: 2 }),
    makePage({ id: 'c', title: 'Archived notes', updatedAt: 9, archivedAt: 1 }),
    makePage({ id: 'd', title: 'Notes on design', updatedAt: 1 }),
  ].map((p) => [p.id, p]),
);

describe('searchPages', () => {
  it('offers the most recently edited live pages for an empty query', () => {
    expect(searchPages(pages, '').map((p) => p.id)).toEqual(['a', 'b', 'd']);
  });

  it('matches Persian titles regardless of ZWNJ and Arabic letter variants', () => {
    expect(searchPages(pages, 'يادداشتهاي').map((p) => p.id)).toEqual(['a']);
  });

  it('excludes archived pages, the excluded id, and honours the limit', () => {
    // prefix match ("Notes on design") outranks a later word match ("Meeting notes")
    expect(searchPages(pages, 'notes').map((p) => p.id)).toEqual(['d', 'b']);
    expect(searchPages(pages, '', { excludeId: 'a' }).map((p) => p.id)).toEqual(['b', 'd']);
    expect(searchPages(pages, '', { limit: 1 })).toHaveLength(1);
  });
});
