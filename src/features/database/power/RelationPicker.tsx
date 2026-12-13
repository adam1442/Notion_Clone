import { Check, Search } from 'lucide-react';
import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useShallow } from 'zustand/react/shallow';
import type { ID } from '@/core/model/types';
import { normalizeText } from '@/core/search/normalize';
import { useT } from '@/i18n/useT';
import { selectLiveRows } from '@/store/selectors';
import { useUiStore } from '@/store/uiStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import styles from '../database.module.css';
import power from './power.module.css';

/** Rendering cap: beyond this the user narrows the search (keeps the listbox instant). */
const MAX_OPTIONS = 100;

export interface RelationPickerProps {
  targetDatabaseId: ID;
  selected: readonly ID[];
  onChange: (ids: ID[]) => void;
  onDone: () => void;
}

/**
 * Searchable multi-select of the rows of the related database. ARIA combobox + multiselectable
 * listbox: the focus stays in the search field, Up/Down move the active option, Enter or Space-less
 * toggling (Enter) links/unlinks, Escape closes. Search goes through the phase-5 normaliser so
 * Arabic/Persian letter and digit variants match each other.
 */
export function RelationPicker({ targetDatabaseId, selected, onChange, onDone }: RelationPickerProps) {
  const t = useT();
  const listId = useId();
  const announce = useUiStore((s) => s.announce);
  const rows = useWorkspaceStore(useShallow((s) => selectLiveRows(s.pages, targetDatabaseId)));
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);

  const needle = normalizeText(query.trim());
  const matches = useMemo(
    () =>
      rows
        .filter((row) => needle === '' || normalizeText(row.title).includes(needle))
        .slice(0, MAX_OPTIONS),
    [rows, needle],
  );
  const chosen = new Set(selected);
  const activeIndex = Math.min(active, Math.max(0, matches.length - 1));
  const titleOf = (title: string): string => (title.trim() === '' ? t('rel.untitled') : title);

  const toggle = (id: ID, title: string): void => {
    const linked = chosen.has(id);
    onChange(linked ? selected.filter((x) => x !== id) : [...selected, id]);
    announce(t(linked ? 'rel.announce.unlinked' : 'rel.announce.linked', { title: titleOf(title) }));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const next = activeIndex + (event.key === 'ArrowDown' ? 1 : -1);
      const clamped = Math.max(0, Math.min(matches.length - 1, next));
      setActive(clamped);
      listRef.current?.children[clamped]?.scrollIntoView({ block: 'nearest' });
    } else if (event.key === 'Home' || event.key === 'End') {
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        setActive(event.key === 'Home' ? 0 : matches.length - 1);
      }
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const row = matches[activeIndex];
      if (row) toggle(row.id, row.title);
    }
  };

  const activeRow = matches[activeIndex];
  return (
    <div className={styles['panel']}>
      <div className={power['pickerSearch']}>
        <Search size={14} aria-hidden="true" />
        <input
          className={power['pickerInput']}
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={activeRow ? `${listId}-${activeRow.id}` : undefined}
          aria-label={t('rel.search')}
          placeholder={t('rel.search')}
          dir="auto"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          // eslint-disable-next-line jsx-a11y/no-autofocus -- the popover exists to search: focus lands here
          autoFocus
        />
      </div>
      <p className={styles['hint']} aria-live="polite">
        {t('rel.selectedCount', { count: selected.length })}
      </p>
      {matches.length === 0 ? (
        <p className={styles['hint']}>{t('rel.empty')}</p>
      ) : (
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          aria-multiselectable="true"
          aria-label={t('rel.listLabel')}
          className={power['pickerList']}
        >
          {matches.map((row, index) => {
            const isChosen = chosen.has(row.id);
            return (
              // Options are operated from the combobox input (aria-activedescendant); the click is the pointer path.
              // eslint-disable-next-line jsx-a11y/click-events-have-key-events
              <li
                key={row.id}
                id={`${listId}-${row.id}`}
                role="option"
                aria-selected={isChosen}
                data-active={index === activeIndex || undefined}
                className={power['pickerOption']}
                onMouseMove={() => setActive(index)}
                onClick={() => toggle(row.id, row.title)}
              >
                <span className={power['pickerCheck']} aria-hidden="true">
                  {isChosen ? <Check size={13} /> : null}
                </span>
                <span dir="auto" className={power['pickerTitle']}>
                  {titleOf(row.title)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      <div className={styles['panelFooter']}>
        <button type="button" className={styles['menuButton']} onClick={onDone}>
          {t('rel.done')}
        </button>
      </div>
    </div>
  );
}
