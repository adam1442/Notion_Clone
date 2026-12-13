import type { Property, SelectOption } from '../model/database';
import type { PropValue } from '../model/types';
import { normalizeUrl } from '../editor/url';
import { normalizeText, parseLooseNumber } from '../query/text';
import { isIsoDate, toDateSpan } from '../query/values';

/**
 * Spreadsheet interchange (Excel, Google Sheets, Numbers all speak TSV on the clipboard).
 * A cell containing a tab, newline or double quote is wrapped in quotes with `"` doubled: the
 * convention all three apps use, so multi-line cells round-trip.
 */
export function serializeTsv(grid: readonly (readonly string[])[]): string {
  return grid
    .map((row) =>
      row
        .map((cell) => (/[\t\n\r"]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell))
        .join('\t'),
    )
    .join('\n');
}

export function parseTsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  let cellStart = true;
  const pushCell = (): void => {
    row.push(cell);
    cell = '';
    cellStart = true;
  };
  const pushRow = (): void => {
    pushCell();
    rows.push(row);
    row = [];
  };
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charAt(i);
    if (quoted) {
      if (ch === '"') {
        if (text.charAt(i + 1) === '"') {
          cell += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"' && cellStart) {
      quoted = true;
      cellStart = false;
    } else if (ch === '\t') {
      pushCell();
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text.charAt(i + 1) === '\n') i += 1;
      pushRow();
    } else {
      cell += ch;
      cellStart = false;
    }
  }
  // A trailing newline (every spreadsheet adds one) must not create a phantom empty row.
  if (cell !== '' || row.length > 0) pushRow();
  return rows;
}

/** Text that represents a cell on the clipboard: plain, locale-independent (ASCII digits, ISO dates). */
export function cellToText(prop: Property, value: PropValue): string {
  if (value === null) return '';
  switch (prop.type) {
    case 'relation':
    case 'rollup':
    case 'formula':
      return '';
    case 'title':
    case 'text':
    case 'url':
      return typeof value === 'string' ? value : '';
    case 'number':
      return typeof value === 'number' ? String(value) : '';
    case 'checkbox':
      return value === true ? 'TRUE' : 'FALSE';
    case 'select':
    case 'status':
      return (prop.options ?? []).find((o) => o.id === value)?.name ?? '';
    case 'multiSelect': {
      const ids = Array.isArray(value) ? value : [];
      return (prop.options ?? [])
        .filter((o) => ids.includes(o.id))
        .map((o) => o.name)
        .join(', ');
    }
    case 'date':
    case 'createdTime':
    case 'updatedTime': {
      const span = toDateSpan(value);
      return span ? (span.end ? `${span.start} → ${span.end}` : span.start) : '';
    }
  }
}

export interface ParsedCell {
  /** `undefined` means the text could not be interpreted: the target cell is left untouched. */
  value: PropValue | undefined;
  /** Option names that must be created first (select-like columns); `value` is then resolved later. */
  createOptions: string[];
}

function parseDate(text: string): PropValue | undefined {
  const t = normalizeText(text.trim());
  if (t === '') return null;
  const parts = t.split(/\s*(?:→|->|–|—|\.\.)\s*/);
  const norm = (s: string): string | null => {
    if (isIsoDate(s)) return s;
    const m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(s);
    if (!m) return null;
    const iso = `${m[1]}-${(m[2] ?? '').padStart(2, '0')}-${(m[3] ?? '').padStart(2, '0')}`;
    return isIsoDate(iso) ? iso : null;
  };
  const start = norm(parts[0] ?? '');
  if (start === null) return undefined;
  if (parts.length === 1) return start;
  const end = norm(parts[1] ?? '');
  return end !== null && end >= start ? { start, end } : start;
}

function findOption(options: readonly SelectOption[], name: string): SelectOption | undefined {
  const key = normalizeText(name.trim());
  return options.find((o) => normalizeText(o.name) === key);
}

/**
 * Interprets pasted text for a property. Select-like cells match options by name (case/script
 * insensitive); unknown names are reported in `createOptions` so the caller can create them in
 * the same undoable step.
 */
export function textToCell(
  prop: Property,
  text: string,
  extraOptions: readonly SelectOption[] = [],
): ParsedCell {
  const plain = (value: PropValue | undefined): ParsedCell => ({ value, createOptions: [] });
  const trimmed = text.trim();
  switch (prop.type) {
    case 'relation':
    case 'rollup':
    case 'formula':
      return plain(undefined); // derived/linked cells cannot be pasted into
    case 'title':
    case 'text':
      return plain(prop.type === 'title' ? text.replace(/\s*\n\s*/g, ' ').trim() : text);
    case 'url':
      if (trimmed === '') return plain(null);
      return plain(normalizeUrl(trimmed) !== null ? trimmed : undefined);
    case 'number': {
      if (trimmed === '') return plain(null);
      const n = parseLooseNumber(trimmed);
      return plain(n === null ? undefined : n);
    }
    case 'checkbox': {
      const w = normalizeText(trimmed);
      if (['true', 'yes', '1', '✓', '✔', 'بله', 'آری'].includes(w)) return plain(true);
      if (['false', 'no', '0', '', 'خیر', 'نه'].includes(w)) return plain(false);
      return plain(undefined);
    }
    case 'date':
      return plain(parseDate(trimmed));
    case 'select':
    case 'status': {
      if (trimmed === '') return plain(null);
      const found = findOption([...(prop.options ?? []), ...extraOptions], trimmed);
      if (found) return plain(found.id);
      return prop.type === 'status'
        ? plain(undefined)
        : { value: undefined, createOptions: [trimmed] };
    }
    case 'multiSelect': {
      if (trimmed === '') return plain(null);
      const names = trimmed
        .split(/[,،;؛]/)
        .map((s) => s.trim())
        .filter((s) => s !== '');
      const all = [...(prop.options ?? []), ...extraOptions];
      const ids: string[] = [];
      const create: string[] = [];
      for (const name of names) {
        const found = findOption(all, name);
        if (found) {
          if (!ids.includes(found.id)) ids.push(found.id);
        } else if (!create.some((c) => normalizeText(c) === normalizeText(name))) {
          create.push(name);
        }
      }
      return create.length > 0 ? { value: undefined, createOptions: create } : plain(ids);
    }
    case 'createdTime':
    case 'updatedTime':
      return plain(undefined);
  }
}
