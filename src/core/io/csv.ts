import { parseLooseNumber } from '../query/text';
import type { PropType } from '../model/database';

/** RFC 4180 CSV for spreadsheets (Excel/Sheets/Notion exports). Pure and DOM-free. */

export type Delimiter = ',' | ';' | '\t';

/** Picks the delimiter that yields the most consistent column count on the first lines. */
export function detectDelimiter(text: string): Delimiter {
  const sample = text.replace(/^\uFEFF/, '').split(/\r?\n/).slice(0, 10).join('\n');
  let best: Delimiter = ',';
  let bestScore = -1;
  for (const candidate of [',', ';', '\t'] as const) {
    const rows = parseCsv(sample, candidate).filter((row) => row.length > 1 || (row[0] ?? '') !== '');
    if (rows.length === 0) continue;
    const width = rows[0]?.length ?? 0;
    const consistent = rows.filter((row) => row.length === width).length;
    const score = width > 1 ? consistent * 100 + width : 0;
    if (score > bestScore) {
      bestScore = score;
      best = candidate;
    }
  }
  return best;
}

export function parseCsv(text: string, delimiter: Delimiter = detectDelimiter(text)): string[][] {
  const source = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let i = 0;
  const endField = (): void => {
    row.push(field);
    field = '';
  };
  const endRow = (): void => {
    endField();
    rows.push(row);
    row = [];
  };
  while (i < source.length) {
    const ch = source[i] ?? '';
    if (quoted) {
      if (ch === '"') {
        if (source[i + 1] === '"') {
          field += '"';
          i += 1;
        } else quoted = false;
      } else field += ch;
    } else if (ch === '"' && field === '') quoted = true;
    else if (ch === delimiter) endField();
    else if (ch === '\n') endRow();
    else if (ch === '\r') {
      if (source[i + 1] === '\n') i += 1;
      endRow();
    } else field += ch;
    i += 1;
  }
  if (field !== '' || row.length > 0) endRow();
  // A trailing blank line is not a record.
  const last = rows[rows.length - 1];
  if (last && last.length === 1 && last[0] === '') rows.pop();
  return rows;
}


const NEEDS_QUOTES = /[",\n\r;\t]|^\s|\s$/;

/** Serialises rows (a cell is quoted when it holds a delimiter, quote, newline or edge whitespace). */
export function toCsv(rows: readonly (readonly string[])[]): string {
  return rows
    .map((row) =>
      row
        .map((cell) => (NEEDS_QUOTES.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell))
        .join(','),
    )
    .join('\r\n');
}

// ---- Column type inference (import preview) ----

export interface ColumnGuess {
  name: string;
  type: PropType;
  /** Distinct values for select / multiSelect columns (in first-seen order). */
  options: string[];
}

export const IMPORTABLE_TYPES: readonly PropType[] = [
  'title',
  'text',
  'number',
  'select',
  'multiSelect',
  'date',
  'checkbox',
  'url',
];

const BOOL_WORDS = new Set(['true', 'false', 'yes', 'no', 'بله', 'خیر', '✓', '✔']);
const DATE_RE = /^\d{4}[-/]\d{1,2}[-/]\d{1,2}(?:[ T]\d{1,2}:\d{2})?$/;
const URL_RE = /^https?:\/\/\S+$/i;
const TITLE_NAMES = new Set(['name', 'title', 'task', 'عنوان', 'نام', 'موضوع']);

/** `2024/3/5` or `2024-03-05 14:30` -> `2024-03-05` / `2024-03-05T14:30`; null when it is not a Gregorian date. */
export function toIsoDate(value: string): string | null {
  const match = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?$/.exec(value.trim());
  if (!match) return null;
  const [, y, m, d, hh, mm] = match;
  const month = Number(m);
  const day = Number(d);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = `${y}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return hh !== undefined && mm !== undefined ? `${date}T${hh.padStart(2, '0')}:${mm}` : date;
}

function guessType(values: readonly string[]): { type: PropType; options: string[] } {
  const filled = values.map((v) => v.trim()).filter((v) => v !== '');
  if (filled.length === 0) return { type: 'text', options: [] };
  const lower = filled.map((v) => v.toLowerCase());
  if (lower.every((v) => BOOL_WORDS.has(v))) return { type: 'checkbox', options: [] };
  if (filled.every((v) => parseLooseNumber(v) !== null)) return { type: 'number', options: [] };
  if (filled.every((v) => DATE_RE.test(v) && toIsoDate(v) !== null)) return { type: 'date', options: [] };
  if (filled.every((v) => URL_RE.test(v))) return { type: 'url', options: [] };
  const distinct = [...new Set(filled)];
  const categorical = filled.length >= 4 && distinct.length <= 12 && distinct.length <= filled.length / 2;
  if (categorical && filled.every((v) => v.length <= 40)) return { type: 'select', options: distinct };
  const tokens = filled.flatMap((v) => v.split(/\s*,\s*/)).filter((t) => t !== '');
  const tokenSet = [...new Set(tokens)];
  const multi =
    filled.some((v) => v.includes(',')) &&
    filled.every((v) => v.length <= 80) &&
    tokenSet.length <= 15 &&
    tokenSet.length <= tokens.length / 2;
  if (multi) return { type: 'multiSelect', options: tokenSet };
  return { type: 'text', options: [] };
}

/** Guesses a property type per column; exactly one column becomes the title (named like a title, else the first). */
export function inferColumns(header: readonly string[], rows: readonly (readonly string[])[]): ColumnGuess[] {
  let titleIndex = header.findIndex((h) => TITLE_NAMES.has(h.trim().toLowerCase()));
  if (titleIndex < 0) titleIndex = 0;
  return header.map((name, column) => {
    if (column === titleIndex) return { name, type: 'title', options: [] };
    const guess = guessType(rows.map((row) => row[column] ?? ''));
    return { name, ...guess };
  });
}

/** Distinct non-empty values of a column, for when the user switches a column to select/multiSelect. */
export function distinctValues(
  rows: readonly (readonly string[])[],
  column: number,
  multi: boolean,
): string[] {
  const seen = new Set<string>();
  for (const row of rows) {
    const raw = (row[column] ?? '').trim();
    if (raw === '') continue;
    for (const part of multi ? raw.split(/\s*,\s*/) : [raw]) if (part !== '') seen.add(part);
  }
  return [...seen].slice(0, 200);
}
