/* eslint-disable jsx-a11y/click-events-have-key-events -- gridcell keyboard behaviour (Enter/F2/Space/arrows) is implemented once by the grid's key handler in TableView; the click here is the pointer equivalent. */
import {
  memo,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import { isReadOnlyType, type Property, type SelectOption } from '@/core/model/database';
import type { ID, Page, PropValue } from '@/core/model/types';
import { normalizeUrl } from '@/core/editor/url';
import { getCellValue } from '@/core/query/values';
import { parseLooseNumber } from '@/core/query/text';
import { useT } from '@/i18n/useT';
import { Popover } from '@/ui/Popover';
import { CellDisplay } from '../CellDisplay';
import { DatePanel } from '../editors/DatePanel';
import { OptionsEditor } from '../editors/OptionsEditor';
import { SelectPanel } from '../editors/SelectPanel';
import { RelationPicker } from '../power/RelationPicker';
import type { DbFormat } from '../format';
import styles from '../database.module.css';

export type MoveAfterEdit = 'down' | 'right' | 'left' | 'none';

/** Stable object of callbacks (delegating to the latest closure) so memoised rows stay memoised. */
export interface GridApi {
  focusCell: (r: number, c: number) => void;
  pointerDown: (r: number, c: number) => void;
  clickCell: (r: number, c: number, event: MouseEvent) => void;
  startEdit: (r: number, c: number, initial?: string) => void;
  stopEdit: () => void;
  commit: (
    r: number,
    c: number,
    rowId: ID,
    propId: ID,
    value: PropValue,
    move: MoveAfterEdit,
  ) => void;
  setCell: (rowId: ID, propId: ID, value: PropValue) => void;
  createOption: (rowId: ID, propId: ID, name: string, multi: boolean) => void;
  setOptions: (propId: ID, options: SelectOption[]) => void;
  setIncludeTime: (propId: ID, include: boolean) => void;
  toggleRow: (index: number, shift: boolean) => void;
  openRow: (id: ID) => void;
  refocus: () => void;
}

export const POPOVER_TYPES = new Set(['select', 'multiSelect', 'status', 'date', 'relation']);

interface InlineInputProps {
  prop: Property;
  initial: string;
  replace: boolean;
  onCommit: (value: PropValue, move: MoveAfterEdit) => void;
  onCancel: () => void;
}

/** Text / number / url / title editor inside the cell. Enter ↓, Tab →, Shift+Tab ←, Esc cancels. */
function InlineInput({ prop, initial, replace, onCommit, onCancel }: InlineInputProps) {
  const t = useT();
  const [draft, setDraft] = useState(initial);
  const [invalid, setInvalid] = useState(false);
  const finished = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => inputRef.current?.focus(), []);

  const parse = (): { ok: true; value: PropValue } | { ok: false } => {
    const text = draft.trim();
    switch (prop.type) {
      case 'number': {
        if (text === '') return { ok: true, value: null };
        const n = parseLooseNumber(text);
        return n === null ? { ok: false } : { ok: true, value: n };
      }
      case 'url':
        if (text === '') return { ok: true, value: null };
        return normalizeUrl(text) === null ? { ok: false } : { ok: true, value: text };
      case 'title':
        return { ok: true, value: draft };
      default:
        return { ok: true, value: draft === '' ? null : draft };
    }
  };

  const finish = (move: MoveAfterEdit): void => {
    if (finished.current) return;
    const parsed = parse();
    if (!parsed.ok) {
      setInvalid(true);
      return;
    }
    finished.current = true;
    onCommit(parsed.value, move);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    event.stopPropagation(); // the grid's key handler must not see keys typed into the editor
    if (event.key === 'Enter') {
      event.preventDefault();
      finish('down');
    } else if (event.key === 'Tab') {
      event.preventDefault();
      finish(event.shiftKey ? 'left' : 'right');
    } else if (event.key === 'Escape') {
      event.preventDefault();
      finished.current = true;
      onCancel();
    }
  };

  return (
    <input
      ref={inputRef}
      className={styles['cellInput']}
      aria-label={t('db.edit.cell', { name: prop.name })}
      aria-invalid={invalid || undefined}
      dir={prop.type === 'url' || prop.type === 'number' ? 'ltr' : 'auto'}
      inputMode={prop.type === 'number' ? 'decimal' : undefined}
      value={draft}
      onFocus={(event) => {
        const el = event.currentTarget;
        if (replace) el.setSelectionRange(el.value.length, el.value.length);
        else el.select();
      }}
      onChange={(event) => {
        setDraft(event.target.value);
        setInvalid(false);
      }}
      onKeyDown={onKeyDown}
      onBlur={() => {
        if (finished.current) return;
        if (parse().ok) finish('none');
        else {
          finished.current = true;
          onCancel();
        }
      }}
    />
  );
}

function PopoverBody({ row, prop, api }: { row: Page; prop: Property; api: GridApi }) {
  const [editOptions, setEditOptions] = useState(false);
  const value = getCellValue(row, prop);
  if (prop.type === 'relation') {
    return prop.relation ? (
      <RelationPicker
        targetDatabaseId={prop.relation.targetDatabaseId}
        selected={Array.isArray(value) ? value : []}
        onChange={(ids) => api.setCell(row.id, prop.id, ids)}
        onDone={api.stopEdit}
      />
    ) : null;
  }
  if (prop.type === 'date') {
    return (
      <DatePanel
        value={value}
        includeTime={prop.dateIncludeTime === true}
        allowRange
        onChange={(next) => api.setCell(row.id, prop.id, next)}
        onIncludeTimeChange={(include) => api.setIncludeTime(prop.id, include)}
        onDone={api.stopEdit}
      />
    );
  }
  if (editOptions) {
    return (
      <OptionsEditor
        prop={prop}
        onChange={(options) => api.setOptions(prop.id, options)}
        onBack={() => setEditOptions(false)}
      />
    );
  }
  const multi = prop.type === 'multiSelect';
  return (
    <SelectPanel
      prop={prop}
      value={value}
      multi={multi}
      onChange={(next) => api.setCell(row.id, prop.id, next)}
      onCreate={
        prop.type === 'status'
          ? undefined
          : (name) => api.createOption(row.id, prop.id, name, multi)
      }
      onEditOptions={() => setEditOptions(true)}
      onDone={api.stopEdit}
    />
  );
}

export interface TableCellProps {
  row: Page;
  r: number;
  c: number;
  prop: Property;
  width: number;
  sticky: boolean;
  isActive: boolean;
  editing: { initial?: string } | null;
  inRange: boolean;
  fmt: DbFormat;
  wrap: boolean;
  api: GridApi;
}

export const TableCell = memo(function TableCell({
  row,
  r,
  c,
  prop,
  width,
  sticky,
  isActive,
  editing,
  inRange,
  fmt,
  wrap,
  api,
}: TableCellProps) {
  const t = useT();
  const value = getCellValue(row, prop);
  const popover = POPOVER_TYPES.has(prop.type) && (prop.type !== 'relation' || !!prop.relation);

  const cell = (
    <div
      role="gridcell"
      aria-colindex={c + 1}
      aria-selected={inRange || undefined}
      aria-readonly={isReadOnlyType(prop.type) || undefined}
      tabIndex={isActive ? 0 : -1}
      data-cell={`${r}:${c}`}
      data-active={isActive || undefined}
      data-range={inRange || undefined}
      data-sticky={sticky || undefined}
      data-wrap={wrap || undefined}
      data-type={prop.type}
      className={styles['cell']}
      style={{ inlineSize: width, ...(sticky ? { insetInlineStart: 52 } : {}) }}
      onFocus={() => api.focusCell(r, c)}
      onPointerDown={() => api.pointerDown(r, c)}
      onClick={(event) => api.clickCell(r, c, event)}
      onDoubleClick={() => {
        if (!popover && prop.type !== 'checkbox' && !isReadOnlyType(prop.type) && prop.type !== 'relation') api.startEdit(r, c);
      }}
    >
      {editing && !popover && prop.type !== 'checkbox' && !isReadOnlyType(prop.type) && prop.type !== 'relation' ? (
        <InlineInput
          prop={prop}
          initial={
            editing.initial ??
            (typeof value === 'string' ? value : typeof value === 'number' ? String(value) : '')
          }
          replace={editing.initial !== undefined}
          onCommit={(next, move) => api.commit(r, c, row.id, prop.id, next, move)}
          onCancel={api.stopEdit}
        />
      ) : (
        <CellDisplay
          prop={prop}
          value={value}
          rowTitle={row.title}
          fmt={fmt}
          wrap={wrap}
          onToggle={
            prop.type === 'checkbox'
              ? (checked) => api.setCell(row.id, prop.id, checked)
              : undefined
          }
        />
      )}
    </div>
  );

  if (editing && popover) {
    return (
      <Popover.Root open onOpenChange={(open) => (open ? undefined : api.stopEdit())}>
        <Popover.Anchor asChild>{cell}</Popover.Anchor>
        <Popover.Content
          label={t('db.edit.cell', { name: prop.name })}
          className={styles['popoverContent']}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            api.refocus();
          }}
        >
          <PopoverBody row={row} prop={prop} api={api} />
        </Popover.Content>
      </Popover.Root>
    );
  }
  return cell;
});
