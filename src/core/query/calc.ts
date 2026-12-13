import type { CalcKind, Property, PropType } from '../model/database';
import type { Page } from '../model/types';
import { getCellValue, isEmptyValue } from './values';

/** Which footer calculations make sense for a type (the first entry is always `none`). */
export function calcsFor(type: PropType): readonly CalcKind[] {
  switch (type) {
    case 'number':
      return ['none', 'count', 'countEmpty', 'countFilled', 'sum', 'avg', 'min', 'max'];
    case 'checkbox':
      return ['none', 'count', 'percentChecked'];
    default:
      return ['none', 'count', 'countEmpty', 'countFilled'];
  }
}

/**
 * Computes one footer cell over the *filtered* rows. Returns null when the calculation has no
 * answer (no numbers for avg/min/max, no rows for a percentage). `percentChecked` is a fraction
 * 0..1 so the UI can format it per locale.
 */
export function computeCalc(kind: CalcKind, rows: readonly Page[], prop: Property): number | null {
  switch (kind) {
    case 'none':
      return null;
    case 'count':
      return rows.length;
    case 'countEmpty':
      return rows.reduce((n, r) => n + (isEmptyValue(getCellValue(r, prop)) ? 1 : 0), 0);
    case 'countFilled':
      return rows.reduce((n, r) => n + (isEmptyValue(getCellValue(r, prop)) ? 0 : 1), 0);
    case 'percentChecked': {
      if (rows.length === 0) return null;
      const checked = rows.reduce((n, r) => n + (getCellValue(r, prop) === true ? 1 : 0), 0);
      return checked / rows.length;
    }
    case 'sum':
    case 'avg':
    case 'min':
    case 'max': {
      let count = 0;
      let sum = 0;
      let min = Infinity;
      let max = -Infinity;
      for (const row of rows) {
        const value = getCellValue(row, prop);
        if (typeof value !== 'number') continue;
        count += 1;
        sum += value;
        if (value < min) min = value;
        if (value > max) max = value;
      }
      if (kind === 'sum') return sum;
      if (count === 0) return null;
      return kind === 'avg' ? sum / count : kind === 'min' ? min : max;
    }
  }
}
