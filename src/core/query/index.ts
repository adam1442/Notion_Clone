import type { Property, View } from '../model/database';
import type { Page } from '../model/types';
import { applyFilter } from './filter';
import { applySorts } from './sort';
import { normalizeText } from './text';
import { getCellValue } from './values';

export { applyFilter, compileFilterGroup, filterOpsFor, MAX_FILTER_DEPTH } from './filter';
export { applySorts, collator } from './sort';
export { groupRows, type RowGroup } from './group';
export { validatePropValue, type ValidationResult } from './validate';
export { calcsFor, computeCalc } from './calc';

/** Text a cell contributes to database search (select-like cells search by option *name*). */
function searchableText(page: Page, prop: Property): string {
  const value = getCellValue(page, prop);
  switch (prop.type) {
    case 'title':
    case 'text':
    case 'url':
      return typeof value === 'string' ? value : '';
    case 'number':
      return typeof value === 'number' ? String(value) : '';
    case 'select':
    case 'status':
      return (prop.options ?? []).find((o) => o.id === value)?.name ?? '';
    case 'multiSelect': {
      const ids = Array.isArray(value) ? value : [];
      return (prop.options ?? [])
        .filter((o) => ids.includes(o.id))
        .map((o) => o.name)
        .join(' ');
    }
    default:
      return '';
  }
}

export function applySearch(
  rows: readonly Page[],
  query: string,
  properties: readonly Property[],
): Page[] {
  const needle = normalizeText(query.trim());
  if (needle === '') return rows.slice();
  return rows.filter((row) =>
    properties.some((prop) => normalizeText(searchableText(row, prop)).includes(needle)),
  );
}

/**
 * The one entry point every view type uses: filter → search → sort. Without any sort the rows keep
 * their manual order (the fractional `order` index), which is also what makes drag-to-reorder
 * meaningful.
 */
export function queryRows(
  rows: readonly Page[],
  properties: readonly Property[],
  view: Pick<View, 'filter' | 'sorts'>,
  search = '',
): Page[] {
  let out = applyFilter(rows, view.filter, properties);
  if (search.trim() !== '') out = applySearch(out, search, properties);
  return applySorts(out, view.sorts, properties);
}
