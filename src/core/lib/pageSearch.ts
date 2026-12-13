import type { ID, Page } from '../model/types';
import { fuzzyFilter } from './fuzzy';

export interface PageSearchOptions {
  excludeId?: ID;
  limit?: number;
}

/**
 * Pages matching `query` by title (live pages only, Persian-normalised fuzzy match).
 * With an empty query the most recently edited pages are offered first.
 */
export function searchPages(
  pages: Readonly<Record<ID, Page>>,
  query: string,
  { excludeId, limit = 8 }: PageSearchOptions = {},
): Page[] {
  const live = Object.values(pages)
    .filter((p) => p.archivedAt === null && p.id !== excludeId)
    .sort((a, b) => b.updatedAt - a.updatedAt);
  return fuzzyFilter(live, query, (page) => [{ text: page.title, weight: 1 }]).slice(0, limit);
}
