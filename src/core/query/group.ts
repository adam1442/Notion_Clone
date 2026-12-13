import type { Property } from '../model/database';
import type { ID, Page } from '../model/types';
import { applySorts } from './sort';
import { getCellValue } from './values';

export interface RowGroup {
  /** Stable key: option id, `checked`/`unchecked`, the text value, or `''` for "no value". */
  key: string;
  /** Option id for select-like groups, else null. */
  optionId: ID | null;
  /** Display text for non-option groups (the raw value), null for the "no value" group. */
  label: string | null;
  rows: Page[];
}

/**
 * Groups rows by a property (board/list views reuse this in phase 4). Select-like properties
 * produce one group per option in option order (including empty ones, so a board can show empty
 * columns) plus a trailing "no value" group; a multiSelect row appears in every group it belongs
 * to. Other types group by distinct value, ordered by the standard comparator. Row order inside a
 * group is the input order.
 */
export function groupRows(rows: readonly Page[], prop: Property | null): RowGroup[] {
  if (!prop) return [{ key: '', optionId: null, label: null, rows: rows.slice() }];

  if (prop.type === 'select' || prop.type === 'status' || prop.type === 'multiSelect') {
    const groups = new Map<string, RowGroup>(
      (prop.options ?? []).map((o) => [
        o.id,
        { key: o.id, optionId: o.id, label: o.name, rows: [] },
      ]),
    );
    const none: RowGroup = { key: '', optionId: null, label: null, rows: [] };
    for (const row of rows) {
      const value = getCellValue(row, prop);
      const ids = Array.isArray(value) ? value : typeof value === 'string' ? [value] : [];
      const known = ids.filter((id) => groups.has(id));
      if (known.length === 0) none.rows.push(row);
      for (const id of known) groups.get(id)?.rows.push(row);
    }
    return [...groups.values(), none];
  }

  if (prop.type === 'checkbox') {
    const unchecked: RowGroup = { key: 'unchecked', optionId: null, label: 'false', rows: [] };
    const checked: RowGroup = { key: 'checked', optionId: null, label: 'true', rows: [] };
    for (const row of rows) (getCellValue(row, prop) === true ? checked : unchecked).rows.push(row);
    return [unchecked, checked];
  }

  const buckets = new Map<string, Page[]>();
  const none: RowGroup = { key: '', optionId: null, label: null, rows: [] };
  for (const row of rows) {
    const value = getCellValue(row, prop);
    const key =
      typeof value === 'string' || typeof value === 'number'
        ? String(value)
        : value && typeof value === 'object' && !Array.isArray(value)
          ? value.start
          : '';
    if (key.trim() === '') {
      none.rows.push(row);
      continue;
    }
    const bucket = buckets.get(key);
    if (bucket) bucket.push(row);
    else buckets.set(key, [row]);
  }
  // Order the groups by sorting one representative row per group with the standard comparator.
  const representatives = [...buckets.entries()].map(([key, bucket]) => ({
    key,
    row: bucket[0] as Page,
  }));
  const ordered = applySorts(
    representatives.map((r) => r.row),
    [{ propId: prop.id, dir: 'asc' }],
    [prop],
  );
  const keyByRow = new Map(representatives.map((r) => [r.row, r.key]));
  const out: RowGroup[] = ordered.map((row) => {
    const key = keyByRow.get(row) ?? '';
    return { key, optionId: null, label: key, rows: buckets.get(key) ?? [] };
  });
  return [...out, none];
}
