import type { Property, Sort } from '../model/database';
import type { Page } from '../model/types';
import { getCellValue, toDateSpan } from './values';

/**
 * Persian-aware collation. `fa` orders Persian letters correctly (پ after ب, ک before گ, ...),
 * handles Latin text sensibly and `numeric` makes "item 2" sort before "item 10".
 * Falls back to the default locale on runtimes without `fa` data.
 */
export const collator = new Intl.Collator(['fa', 'en'], { numeric: true, sensitivity: 'base' });

/** A sort key is computed once per row per sort level (decorate-sort-undecorate). */
export type SortKey = string | number | readonly number[] | null;

export function compareKeys(a: SortKey, b: SortKey): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (typeof a === 'string' && typeof b === 'string') return collator.compare(a, b);
  if (typeof a === 'object' && a !== null && typeof b === 'object' && b !== null) {
    const length = Math.min(a.length, b.length);
    for (let i = 0; i < length; i += 1) {
      const diff = (a[i] ?? 0) - (b[i] ?? 0);
      if (diff !== 0) return diff;
    }
    return a.length - b.length;
  }
  return 0;
}

/** Sort key of a row for a property; `null` means "empty" and always sorts last. */
export function sortKeyOf(
  page: Page,
  prop: Property,
  optionIndex: ReadonlyMap<string, number>,
): SortKey {
  const value = getCellValue(page, prop);
  switch (prop.type) {
    case 'relation':
      return Array.isArray(value) && value.length > 0 ? value.length : null;
    case 'rollup':
    case 'formula':
      return null; // the view layer sorts these through their derived (effective) type
    case 'title':
    case 'text':
    case 'url':
      return typeof value === 'string' && value.trim() !== '' ? value : null;
    case 'number':
    case 'createdTime':
    case 'updatedTime':
      return typeof value === 'number' ? value : null;
    case 'checkbox':
      return value === true ? 1 : 0;
    case 'select':
    case 'status':
      // Notion-style: options sort by their position in the option list, not alphabetically.
      return typeof value === 'string' ? (optionIndex.get(value) ?? Number.MAX_SAFE_INTEGER) : null;
    case 'multiSelect':
      return Array.isArray(value) && value.length > 0
        ? value.map((id) => optionIndex.get(id) ?? Number.MAX_SAFE_INTEGER).sort((x, y) => x - y)
        : null;
    case 'date': {
      const span = toDateSpan(value);
      return span ? span.start : null;
    }
  }
}

/**
 * Multi-level, stable sort. Properties that no longer exist are skipped. Empty values are placed
 * last in *both* directions (an empty cell is "unknown", not "smallest"). Ties fall back to the
 * original index, so the result is deterministic even if the engine's sort were unstable.
 */
export function applySorts(
  rows: readonly Page[],
  sorts: readonly Sort[],
  properties: readonly Property[],
): Page[] {
  const levels: Array<{ keys: SortKey[]; sign: 1 | -1 }> = [];
  for (const sort of sorts) {
    const prop = properties.find((p) => p.id === sort.propId);
    if (!prop) continue;
    const optionIndex = new Map<string, number>((prop.options ?? []).map((o, i) => [o.id, i]));
    levels.push({
      keys: rows.map((row) => sortKeyOf(row, prop, optionIndex)),
      sign: sort.dir === 'asc' ? 1 : -1,
    });
  }
  if (levels.length === 0) return rows.slice();

  const order = rows.map((_, i) => i);
  order.sort((i, j) => {
    for (const { keys, sign } of levels) {
      const a = keys[i] ?? null;
      const b = keys[j] ?? null;
      if (a === null || b === null) {
        if (a === b) continue;
        return a === null ? 1 : -1;
      }
      const diff = compareKeys(a, b);
      if (diff !== 0) return diff * sign;
    }
    return i - j;
  });
  const out: Page[] = new Array<Page>(rows.length);
  order.forEach((from, to) => {
    out[to] = rows[from] as Page;
  });
  return out;
}
