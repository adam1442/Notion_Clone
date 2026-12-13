import { useEffect, useState } from 'react';
import { isReadOnlyType, type Property, type SelectOption } from '@/core/model/database';
import type { PropValue } from '@/core/model/types';
import { parseLooseNumber } from '@/core/query/text';
import { normalizeUrl } from '@/core/editor/url';
import { useT } from '@/i18n/useT';
import { Popover } from '@/ui/Popover';
import { RelationPicker } from '../power/RelationPicker';
import { CellDisplay } from '../CellDisplay';
import { useDbFormat } from '../format';
import styles from '../database.module.css';
import { DatePanel } from './DatePanel';
import { OptionsEditor } from './OptionsEditor';
import { SelectPanel } from './SelectPanel';

export interface ValueFieldProps {
  prop: Property;
  value: PropValue;
  onChange: (value: PropValue) => void;
  /** Accessible name, e.g. the property name. */
  label: string;
  rowTitle?: string;
  onCreateOption?: (name: string, multi: boolean) => void;
  onSetOptions?: (options: SelectOption[]) => void;
  onIncludeTimeChange?: (include: boolean) => void;
  /** Date range selection is only offered where a range is storable (cells, not filters). */
  allowRange?: boolean;
  /** Filters hold one option id even for multi-select properties. */
  single?: boolean;
}

function TextLike({
  prop,
  value,
  onChange,
  label,
}: Pick<ValueFieldProps, 'prop' | 'value' | 'onChange' | 'label'>) {
  const text = value === null || value === undefined ? '' : String(value);
  const [draft, setDraft] = useState(text);
  const [invalid, setInvalid] = useState(false);
  useEffect(() => setDraft(text), [text]);
  const commit = (): void => {
    const trimmed = draft.trim();
    if (prop.type === 'number') {
      if (trimmed === '') return void (setInvalid(false), onChange(null));
      const n = parseLooseNumber(trimmed);
      if (n === null) return void setInvalid(true);
      setInvalid(false);
      return onChange(n);
    }
    if (prop.type === 'url') {
      if (trimmed === '') return void (setInvalid(false), onChange(null));
      if (normalizeUrl(trimmed) === null) return void setInvalid(true);
      setInvalid(false);
      return onChange(trimmed);
    }
    onChange(prop.type === 'title' ? draft : draft === '' ? null : draft);
  };
  return (
    <input
      className={styles['field']}
      aria-label={label}
      aria-invalid={invalid || undefined}
      dir={prop.type === 'url' || prop.type === 'number' ? 'ltr' : 'auto'}
      inputMode={prop.type === 'number' ? 'decimal' : undefined}
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          commit();
        } else if (event.key === 'Escape') {
          setDraft(text);
          setInvalid(false);
        }
      }}
    />
  );
}

/**
 * One editor for any property type, used where a value is edited outside the grid (row page,
 * peek panel, bulk "set property", filter values). Choice and date types open the same popover
 * panels the table cells use, so behaviour and keyboard handling are identical everywhere.
 */
export function ValueField({
  prop,
  value,
  onChange,
  label,
  rowTitle = '',
  onCreateOption,
  onSetOptions,
  onIncludeTimeChange,
  allowRange = true,
  single = false,
}: ValueFieldProps) {
  const t = useT();
  const fmt = useDbFormat();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);

  if (prop.type === 'relation' && prop.relation) {
    return (
      <Popover.Root open={open} onOpenChange={setOpen}>
        <Popover.Trigger asChild>
          <button type="button" className={styles['valueButton']} aria-label={label}>
            <CellDisplay prop={prop} value={value} rowTitle={rowTitle} fmt={fmt} wrap />
            {Array.isArray(value) && value.length > 0 ? null : (
              <span className={styles['placeholder']}>{t('db.filter.choose')}</span>
            )}
          </button>
        </Popover.Trigger>
        <Popover.Content label={label} className={styles['popoverContent']}>
          <RelationPicker
            targetDatabaseId={prop.relation.targetDatabaseId}
            selected={Array.isArray(value) ? value : []}
            onChange={onChange}
            onDone={() => setOpen(false)}
          />
        </Popover.Content>
      </Popover.Root>
    );
  }
  if (isReadOnlyType(prop.type) || prop.type === 'relation') {
    return (
      <span className={styles['readonlyValue']}>
        <CellDisplay prop={prop} value={value} rowTitle={rowTitle} fmt={fmt} wrap />
      </span>
    );
  }
  if (prop.type === 'checkbox') {
    return (
      <input
        type="checkbox"
        className={styles['checkbox']}
        checked={value === true}
        aria-label={label}
        onChange={(event) => onChange(event.target.checked)}
      />
    );
  }
  if (
    prop.type === 'select' ||
    prop.type === 'multiSelect' ||
    prop.type === 'status' ||
    prop.type === 'date'
  ) {
    const isDate = prop.type === 'date';
    const multi = prop.type === 'multiSelect' && !single;
    return (
      <Popover.Root
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setEditing(false);
        }}
      >
        <Popover.Trigger asChild>
          <button type="button" className={styles['valueButton']} aria-label={label}>
            <CellDisplay prop={prop} value={value} rowTitle={rowTitle} fmt={fmt} wrap />
            {value === null || (Array.isArray(value) && value.length === 0) ? (
              <span className={styles['placeholder']}>
                {isDate ? t('db.date.empty') : t('db.filter.choose')}
              </span>
            ) : null}
          </button>
        </Popover.Trigger>
        <Popover.Content label={label} className={styles['popoverContent']}>
          {isDate ? (
            <DatePanel
              value={value}
              includeTime={prop.dateIncludeTime === true}
              allowRange={allowRange}
              onChange={onChange}
              onIncludeTimeChange={onIncludeTimeChange}
              onDone={() => setOpen(false)}
            />
          ) : editing && onSetOptions ? (
            <OptionsEditor prop={prop} onChange={onSetOptions} onBack={() => setEditing(false)} />
          ) : (
            <SelectPanel
              prop={prop}
              value={value}
              multi={multi}
              onChange={onChange}
              onCreate={
                prop.type !== 'status' && onCreateOption
                  ? (name) => onCreateOption(name, multi)
                  : undefined
              }
              onEditOptions={onSetOptions ? () => setEditing(true) : undefined}
              onDone={() => setOpen(false)}
            />
          )}
        </Popover.Content>
      </Popover.Root>
    );
  }
  return <TextLike prop={prop} value={value} onChange={onChange} label={label} />;
}
