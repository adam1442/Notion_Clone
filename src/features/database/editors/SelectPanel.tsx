/* eslint-disable jsx-a11y/click-events-have-key-events -- ARIA 1.2 combobox: options are operated from the search input via aria-activedescendant (arrows/Enter); clicks are the pointer equivalent. */
import { Check, Settings2 } from 'lucide-react';
import { useId, useMemo, useState, type KeyboardEvent } from 'react';
import type { Property } from '@/core/model/database';
import type { ID, PropValue } from '@/core/model/types';
import { normalizeText } from '@/core/query/text';
import { useT } from '@/i18n/useT';
import { OptionTag, StatusTag } from '../OptionTag';
import styles from '../database.module.css';

export interface SelectPanelProps {
  prop: Property;
  value: PropValue;
  multi: boolean;
  onChange: (value: PropValue) => void;
  /** Present when the user may create options by typing (select / multiSelect, not status). */
  onCreate?: (name: string) => void;
  onEditOptions?: () => void;
  /** Called after a single-select choice so the popover can close. */
  onDone?: () => void;
  initialQuery?: string;
}

/**
 * Combobox + listbox for select, multi-select and status cells (ARIA 1.2 pattern: DOM focus stays
 * in the search input, `aria-activedescendant` points at the highlighted option). Typing filters;
 * when the text matches no option, "Create …" appears as the last choice.
 */
export function SelectPanel({
  prop,
  value,
  multi,
  onChange,
  onCreate,
  onEditOptions,
  onDone,
  initialQuery = '',
}: SelectPanelProps) {
  const t = useT();
  const listId = useId();
  const [query, setQuery] = useState(initialQuery);
  const [highlight, setHighlight] = useState(0);
  const options = useMemo(() => prop.options ?? [], [prop.options]);
  const selected = useMemo(
    () => new Set<ID>(Array.isArray(value) ? value : typeof value === 'string' ? [value] : []),
    [value],
  );

  const needle = normalizeText(query.trim());
  const filtered = useMemo(
    () => options.filter((o) => needle === '' || normalizeText(o.name).includes(needle)),
    [options, needle],
  );
  const canCreate =
    onCreate !== undefined &&
    needle !== '' &&
    !options.some((o) => normalizeText(o.name) === needle);
  const rowCount = filtered.length + (canCreate ? 1 : 0);
  const active = Math.min(highlight, Math.max(0, rowCount - 1));

  const choose = (index: number): void => {
    const option = filtered[index];
    if (option) {
      if (multi) {
        const next = selected.has(option.id)
          ? [...selected].filter((id) => id !== option.id)
          : [...selected, option.id];
        onChange(next.length > 0 ? next : null);
      } else {
        onChange(option.id);
        onDone?.();
      }
    } else if (canCreate) {
      onCreate?.(query.trim());
      setQuery('');
      if (!multi) onDone?.();
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setHighlight(rowCount === 0 ? 0 : (active + 1) % rowCount);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setHighlight(rowCount === 0 ? 0 : (active - 1 + rowCount) % rowCount);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      if (rowCount > 0) choose(active);
    } else if (event.key === 'Backspace' && query === '' && multi && selected.size > 0) {
      const ids = [...selected];
      ids.pop();
      onChange(ids.length > 0 ? ids : null);
    }
  };

  const idFor = (index: number): string => `${listId}-${index}`;
  return (
    <div className={styles['panel']}>
      {multi && selected.size > 0 ? (
        <div className={styles['selectedRow']}>
          {options
            .filter((o) => selected.has(o.id))
            .map((o) => (
              <OptionTag key={o.id} option={o} />
            ))}
        </div>
      ) : null}
      <input
        className={styles['panelInput']}
        role="combobox"
        aria-expanded="true"
        aria-controls={listId}
        aria-activedescendant={rowCount > 0 ? idFor(active) : undefined}
        aria-autocomplete="list"
        aria-label={t('db.edit.search')}
        placeholder={t('db.edit.search')}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setHighlight(0);
        }}
        onKeyDown={onKeyDown}
      />
      <ul
        id={listId}
        role="listbox"
        aria-multiselectable={multi}
        aria-label={prop.name}
        className={styles['optionList']}
      >
        {filtered.map((option, index) => (
          <li
            key={option.id}
            id={idFor(index)}
            role="option"
            aria-selected={selected.has(option.id)}
            data-active={index === active || undefined}
            className={styles['optionItem']}
            onMouseDown={(event) => event.preventDefault()}
            onMouseMove={() => setHighlight(index)}
            onClick={() => choose(index)}
          >
            {prop.type === 'status' ? (
              <StatusTag option={option} index={options.indexOf(option)} count={options.length} />
            ) : (
              <OptionTag option={option} />
            )}
            {selected.has(option.id) ? (
              <Check size={14} aria-hidden="true" className={styles['optionCheck']} />
            ) : null}
          </li>
        ))}
        {canCreate ? (
          <li
            id={idFor(filtered.length)}
            role="option"
            aria-selected={false}
            data-active={filtered.length === active || undefined}
            className={styles['optionItem']}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => choose(filtered.length)}
          >
            <span className={styles['createText']}>
              {t('db.edit.create', { name: query.trim() })}
            </span>
          </li>
        ) : null}
        {rowCount === 0 ? (
          <li role="presentation" className={styles['optionEmpty']}>
            {t('db.edit.noOptions')}
          </li>
        ) : null}
      </ul>
      <div className={styles['panelFooter']}>
        {selected.size > 0 ? (
          <button
            type="button"
            className={styles['linkButton']}
            onClick={() => {
              onChange(null);
              onDone?.();
            }}
          >
            {t('db.edit.clear')}
          </button>
        ) : (
          <span />
        )}
        {onEditOptions ? (
          <button type="button" className={styles['linkButton']} onClick={onEditOptions}>
            <Settings2 size={13} aria-hidden="true" />
            {t('db.edit.editOptions')}
          </button>
        ) : null}
      </div>
    </div>
  );
}
