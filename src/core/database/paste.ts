import type { DatabaseMeta, Property, SelectOption } from '../model/database';
import type { ID, Page, PropValue } from '../model/types';
import { nextOptionColor } from './defaults';
import {
  mergeChanges,
  planAddRows,
  planSetCells,
  type CellEdit,
  type Change,
  type NewRowInit,
} from './ops';
import { cellToText, serializeTsv, textToCell } from './tsv';
import { getCellValue } from '../query/values';
import { normalizeText } from '../query/text';

export interface CellRect {
  r0: number;
  r1: number;
  c0: number;
  c1: number;
}

/** Text for the clipboard: the rectangle of displayed rows × visible columns, as TSV. */
export function copyRect(
  rows: readonly Page[],
  columns: readonly Property[],
  rect: CellRect,
): string {
  const grid: string[][] = [];
  for (let r = rect.r0; r <= rect.r1; r += 1) {
    const row = rows[r];
    if (!row) continue;
    grid.push(
      columns.slice(rect.c0, rect.c1 + 1).map((prop) => cellToText(prop, getCellValue(row, prop))),
    );
  }
  return serializeTsv(grid);
}

export interface PasteArgs {
  meta: DatabaseMeta;
  columns: readonly Property[];
  /** Rows as displayed (after filter/sort). */
  rows: readonly Page[];
  /** All live rows in manual order, used to append new rows at the end. */
  liveRows: readonly Page[];
  start: { row: number; col: number };
  /** When the clipboard holds a single value and a larger range is selected, the value fills it. */
  fillRect?: CellRect | undefined;
  grid: readonly (readonly string[])[];
  now: number;
  makeId: () => ID;
}

export interface PasteResult {
  change: Change;
  cells: number;
  rowsAdded: number;
  optionsCreated: number;
  skipped: number;
}

/**
 * Plans a spreadsheet paste as one undoable change:
 *  - the grid is anchored at the active cell and clipped to the visible columns;
 *  - rows past the end are created (appended); unknown select/multiSelect names become new options;
 *  - cells that cannot be interpreted for their column type, and read-only columns, are skipped
 *    (counted, never silently coerced into garbage).
 */
export function planPaste(args: PasteArgs): PasteResult {
  const { meta, columns, rows, grid, start } = args;
  const empty: PasteResult = {
    change: { upsert: [], remove: [] },
    cells: 0,
    rowsAdded: 0,
    optionsCreated: 0,
    skipped: 0,
  };
  if (grid.length === 0 || columns.length === 0) return empty;

  const single = grid.length === 1 && (grid[0]?.length ?? 0) === 1;
  const rect: CellRect =
    single && args.fillRect
      ? args.fillRect
      : {
          r0: start.row,
          r1: start.row + grid.length - 1,
          c0: start.col,
          c1: start.col + Math.max(...grid.map((r) => r.length)) - 1,
        };
  const lastCol = Math.min(rect.c1, columns.length - 1);

  const textAt = (r: number, c: number): string | undefined => {
    const source = single ? grid[0] : grid[r - rect.r0];
    return single ? source?.[0] : source?.[c - rect.c0];
  };

  // Pass 1: discover option names that do not exist yet, per property.
  const pending = new Map<ID, string[]>();
  for (let r = rect.r0; r <= rect.r1; r += 1) {
    for (let c = rect.c0; c <= lastCol; c += 1) {
      const prop = columns[c];
      const text = textAt(r, c);
      if (!prop || text === undefined) continue;
      const parsed = textToCell(prop, text);
      if (parsed.createOptions.length === 0) continue;
      const names = pending.get(prop.id) ?? [];
      for (const name of parsed.createOptions) {
        if (!names.some((n) => normalizeText(n) === normalizeText(name))) names.push(name);
      }
      pending.set(prop.id, names);
    }
  }
  let optionsCreated = 0;
  const properties = meta.properties.map((prop) => {
    const names = pending.get(prop.id);
    if (!names) return prop;
    const options: SelectOption[] = [...(prop.options ?? [])];
    for (const name of names) {
      options.push({ id: args.makeId(), name, color: nextOptionColor(options) });
      optionsCreated += 1;
    }
    return { ...prop, options };
  });
  const working: DatabaseMeta = { ...meta, properties };
  const workingColumns = columns.map((c) => properties.find((p) => p.id === c.id) ?? c);

  // Pass 2: values.
  const edits: CellEdit[] = [];
  const newRows: NewRowInit[] = [];
  let skipped = 0;
  let cells = 0;
  for (let r = rect.r0; r <= rect.r1; r += 1) {
    const existing = rows[r];
    const init: NewRowInit = { props: {} };
    for (let c = rect.c0; c <= lastCol; c += 1) {
      const prop = workingColumns[c];
      const text = textAt(r, c);
      if (!prop || text === undefined) continue;
      const parsed = textToCell(prop, text);
      const value: PropValue | undefined = parsed.value;
      if (value === undefined || prop.type === 'createdTime' || prop.type === 'updatedTime') {
        skipped += 1;
        continue;
      }
      cells += 1;
      if (existing) edits.push({ rowId: existing.id, propId: prop.id, value });
      else if (prop.type === 'title') init.title = typeof value === 'string' ? value : '';
      else if (value !== null) (init.props ??= {})[prop.id] = value;
    }
    if (!existing) newRows.push(init);
  }

  const setCells = planSetCells(
    working,
    (id) => rows.find((row) => row.id === id),
    edits,
    args.now,
  );
  const added = planAddRows(working, args.liveRows, newRows, {
    now: args.now,
    makeId: args.makeId,
  });
  const metaChange: Change =
    optionsCreated > 0 ? { upsert: [], remove: [], meta: working } : { upsert: [], remove: [] };
  return {
    change: mergeChanges(setCells, added, metaChange),
    cells,
    rowsAdded: added.upsert.length,
    optionsCreated,
    skipped: skipped + setCells.skipped,
  };
}
