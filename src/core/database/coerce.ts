import { hasOptions, type Property, type PropType, type SelectOption } from '../model/database';
import type { ID, Page, PropValue } from '../model/types';
import { normalizeUrl } from '../editor/url';
import { nextOptionColor } from './defaults';
import { normalizeText, parseLooseNumber } from '../query/text';
import { getCellValue, isIsoDate, timestampToIso, toDateSpan } from '../query/values';

/**
 * Property type conversion. Rules (documented in docs/DATA_MODEL.md "Type coercion"):
 *
 * | to \ from    | text/url      | number        | select/status   | multiSelect     | date            | checkbox   |
 * | text         | as is         | digits        | option name     | names joined ", " | ISO (start → end) | "true"     |
 * | url          | if valid link | digits if link| name if link    | —               | —               | —          |
 * | number       | parse (fa/ar digits ok) | as is | parse the name  | —               | —               | 1 / 0      |
 * | select/status| match/create option by name | name | same options | first option (lossy if >1) | ISO text | —   |
 * | multiSelect  | split on , ، ; ؛ | name | [option]        | same options    | ISO text        | —          |
 * | date         | parse ISO     | —             | parse the name  | —               | as is           | —          |
 * | checkbox     | yes/true/۱…   | ≠ 0           | by name         | —               | —               | as is      |
 * | created/updated time | values are dropped (derived from the page) |
 *
 * "lossy" means information is discarded (a value becomes empty, or is truncated). The UI asks for
 * confirmation when `lossyCount > 0`. Option lists are preserved when converting between
 * select-like types so tags survive select ↔ multiSelect ↔ status round trips.
 */

export const MAX_COERCED_OPTIONS = 200;

interface Converted {
  value: PropValue;
  lossy: boolean;
}

export interface CoercionPlan {
  property: Property;
  /** New value for every row whose source value was not empty (null = clear it). */
  values: Map<ID, PropValue>;
  /** Number of rows whose information is (partly) lost. */
  lossyCount: number;
}

const TRUE_WORDS = new Set(['true', 'yes', 'y', '1', '✓', '✔', 'checked', 'بله', 'آری', 'بلی']);
const FALSE_WORDS = new Set(['false', 'no', 'n', '0', 'unchecked', 'خیر', 'نه']);

class OptionBook {
  readonly options: SelectOption[];
  private readonly byName = new Map<string, SelectOption>();
  constructor(
    initial: readonly SelectOption[],
    private readonly makeId: () => ID,
  ) {
    this.options = initial.map((o) => ({ ...o }));
    for (const o of this.options) this.byName.set(normalizeText(o.name), o);
  }
  /** Returns the option for a name, creating it when needed; null past the option cap. */
  resolve(name: string): SelectOption | null {
    const key = normalizeText(name.trim());
    if (key === '') return null;
    const found = this.byName.get(key);
    if (found) return found;
    if (this.options.length >= MAX_COERCED_OPTIONS) return null;
    const created: SelectOption = {
      id: this.makeId(),
      name: name.trim(),
      color: nextOptionColor(this.options),
    };
    this.options.push(created);
    this.byName.set(key, created);
    return created;
  }
}

/** Human-readable text of any value; null when the value has no textual form. */
export function valueToText(prop: Property, value: PropValue): string | null {
  if (value === null) return null;
  switch (prop.type) {
    case 'relation':
    case 'rollup':
    case 'formula':
      return null;
    case 'title':
    case 'text':
    case 'url':
      return typeof value === 'string' && value !== '' ? value : null;
    case 'number':
      return typeof value === 'number' ? String(value) : null;
    case 'checkbox':
      return value === true ? 'true' : null;
    case 'select':
    case 'status':
      return (prop.options ?? []).find((o) => o.id === value)?.name ?? null;
    case 'multiSelect': {
      const ids = Array.isArray(value) ? value : [];
      const names = (prop.options ?? []).filter((o) => ids.includes(o.id)).map((o) => o.name);
      return names.length > 0 ? names.join(', ') : null;
    }
    case 'date':
    case 'createdTime':
    case 'updatedTime': {
      const span = toDateSpan(value);
      return span ? (span.end ? `${span.start} → ${span.end}` : span.start) : null;
    }
  }
}

function parseDateText(text: string): string | null {
  const trimmed = normalizeText(text.trim());
  if (isIsoDate(trimmed)) return trimmed;
  const match = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(trimmed);
  if (!match) return null;
  const iso = `${match[1]}-${(match[2] ?? '').padStart(2, '0')}-${(match[3] ?? '').padStart(2, '0')}`;
  return isIsoDate(iso) ? iso : null;
}

function splitNames(text: string): string[] {
  return text
    .split(/[,،;؛]/)
    .map((s) => s.trim())
    .filter((s) => s !== '');
}

function convertValue(
  from: Property,
  to: PropType,
  value: PropValue,
  book: OptionBook | null,
  sameOptions: boolean,
): Converted {
  const text = valueToText(from, value);
  const lost: Converted = { value: null, lossy: true };

  switch (to) {
    case 'relation':
    case 'rollup':
    case 'formula':
      return lost; // derived types are created, never converted into
    case 'text':
      return text === null ? { value: null, lossy: false } : { value: text, lossy: false };
    case 'url': {
      if (text === null || typeof value === 'boolean') return lost;
      return normalizeUrl(text) !== null ? { value: text, lossy: false } : lost;
    }
    case 'number': {
      if (typeof value === 'number') return { value, lossy: false };
      if (typeof value === 'boolean') return { value: value ? 1 : 0, lossy: false };
      const parsed = text === null ? null : parseLooseNumber(text);
      return parsed === null ? lost : { value: parsed, lossy: false };
    }
    case 'checkbox': {
      if (typeof value === 'boolean') return { value, lossy: false };
      if (typeof value === 'number') return { value: value !== 0, lossy: false };
      const word = normalizeText((text ?? '').trim());
      if (TRUE_WORDS.has(word)) return { value: true, lossy: false };
      if (FALSE_WORDS.has(word)) return { value: false, lossy: false };
      return { value: false, lossy: true };
    }
    case 'date': {
      if (from.type === 'date') return { value, lossy: false };
      if (typeof value === 'number') return { value: timestampToIso(value, false), lossy: false };
      const iso = text === null ? null : parseDateText(text);
      return iso === null ? lost : { value: iso, lossy: false };
    }
    case 'select':
    case 'status': {
      if (!book) return lost;
      if (sameOptions) {
        if (Array.isArray(value)) {
          const first = value[0];
          return first === undefined ? lost : { value: first, lossy: value.length > 1 };
        }
        return { value, lossy: false };
      }
      const option =
        text === null
          ? null
          : book.resolve(Array.isArray(value) ? (text.split(', ')[0] ?? '') : text);
      return option ? { value: option.id, lossy: false } : lost;
    }
    case 'multiSelect': {
      if (!book) return lost;
      if (sameOptions) {
        return Array.isArray(value)
          ? { value, lossy: false }
          : typeof value === 'string'
            ? { value: [value], lossy: false }
            : lost;
      }
      const names =
        text === null ? [] : from.type === 'multiSelect' ? text.split(', ') : splitNames(text);
      const ids = [
        ...new Set(
          names.map((n) => book.resolve(n)?.id).filter((id): id is ID => id !== undefined),
        ),
      ];
      return ids.length > 0 ? { value: ids, lossy: ids.length < names.length } : lost;
    }
    case 'createdTime':
    case 'updatedTime':
    case 'title':
      return lost;
  }
}

export function canConvertTo(from: PropType, to: PropType): boolean {
  return from !== 'title' && to !== 'title' && from !== to;
}

/**
 * Plans a type conversion without touching anything: returns the converted property definition,
 * the new value per row and how many rows lose information.
 */
export function planCoercion(
  prop: Property,
  to: PropType,
  rows: readonly Page[],
  makeId: () => ID,
): CoercionPlan {
  if (!canConvertTo(prop.type, to)) throw new Error(`Cannot convert ${prop.type} to ${to}`);
  const sameOptions = hasOptions(prop.type) && hasOptions(to);
  const book = hasOptions(to)
    ? new OptionBook(sameOptions ? (prop.options ?? []) : [], makeId)
    : null;
  const values = new Map<ID, PropValue>();
  let lossyCount = 0;

  for (const row of rows) {
    const value = getCellValue(row, prop);
    if (value === null || value === '' || (Array.isArray(value) && value.length === 0)) continue;
    if (value === false && prop.type === 'checkbox') {
      values.set(row.id, to === 'number' ? 0 : to === 'checkbox' ? false : null);
      continue; // an unchecked box carries no information worth warning about
    }
    const converted = convertValue(prop, to, value, book, sameOptions);
    values.set(row.id, converted.value);
    if (converted.lossy) lossyCount += 1;
  }

  const next: Property = { id: prop.id, name: prop.name, type: to };
  if (prop.width !== undefined) next.width = prop.width;
  if (book) next.options = book.options;
  if (to === 'number') next.numberFormat = prop.numberFormat ?? 'plain';
  if (to === 'date' && prop.dateIncludeTime !== undefined)
    next.dateIncludeTime = prop.dateIncludeTime;
  return { property: next, values, lossyCount };
}
