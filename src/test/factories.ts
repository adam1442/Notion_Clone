import type { ID, Page } from '@/core/model/types';

let counter = 0;

/** Test factory: order defaults to a zero-padded counter so insertion order is the sort order. */
export function makePage(overrides: Partial<Page> & { id: ID }): Page {
  counter += 1;
  return {
    parentId: null,
    kind: 'page',
    title: overrides.id,
    icon: null,
    cover: null,
    order: String(counter).padStart(4, '1'),
    content: null,
    props: {},
    isFavorite: false,
    archivedAt: null,
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  };
}
