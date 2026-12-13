import { Filter as FilterIcon, FolderPlus, Plus, X } from 'lucide-react';
import type { ReactNode } from 'react';
import {
  isFilterGroup,
  type Filter,
  type FilterGroup,
  type FilterOp,
  type Property,
} from '@/core/model/database';
import {
  countFilters,
  defaultFilterFor,
  filterOpsFor,
  MAX_FILTER_DEPTH,
  opNeedsValue,
} from '@/core/query/filter';
import type { MessageKey } from '@/i18n';
import { useT } from '@/i18n/useT';
import { Button } from '@/ui/Button';
import { IconButton } from '@/ui/IconButton';
import { Popover } from '@/ui/Popover';
import { ValueField } from '../editors/ValueField';
import type { DatabaseController } from '../useDatabase';
import styles from '../database.module.css';

interface GroupEditorProps {
  group: FilterGroup;
  depth: number;
  properties: readonly Property[];
  onChange: (next: FilterGroup) => void;
  onRemove?: () => void;
}

function FilterRow({
  filter,
  properties,
  onChange,
  onRemove,
}: {
  filter: Filter;
  properties: readonly Property[];
  onChange: (next: Filter) => void;
  onRemove: () => void;
}) {
  const t = useT();
  const prop = properties.find((p) => p.id === filter.propId);
  if (!prop) return null;
  const ops = filterOpsFor(prop.type);
  return (
    <div className={styles['filterRow']}>
      <select
        className={styles['select']}
        aria-label={t('db.filter.property')}
        value={filter.propId}
        onChange={(event) => {
          const next = properties.find((p) => p.id === event.target.value);
          if (next) onChange(defaultFilterFor(next));
        }}
      >
        {properties.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
      <select
        className={styles['select']}
        aria-label={t('db.filter.operator')}
        value={filter.op}
        onChange={(event) => {
          const op = event.target.value as FilterOp;
          onChange({
            propId: filter.propId,
            op,
            ...(opNeedsValue(op) && filter.value !== undefined ? { value: filter.value } : {}),
          });
        }}
      >
        {ops.map((op) => (
          <option key={op} value={op}>
            {t(`db.op.${op}` as MessageKey)}
          </option>
        ))}
      </select>
      {opNeedsValue(filter.op) ? (
        prop.type === 'checkbox' ? (
          <select
            className={styles['select']}
            aria-label={t('db.filter.value')}
            value={filter.value === false ? 'false' : 'true'}
            onChange={(event) => onChange({ ...filter, value: event.target.value === 'true' })}
          >
            <option value="true">{t('db.filter.checked')}</option>
            <option value="false">{t('db.filter.unchecked')}</option>
          </select>
        ) : (
          <ValueField
            prop={prop}
            value={filter.value ?? null}
            label={t('db.filter.value')}
            single
            allowRange={false}
            onChange={(value) => onChange({ ...filter, value })}
          />
        )
      ) : (
        <span />
      )}
      <IconButton label={t('db.filter.remove')} size="sm" tooltip={false} onClick={onRemove}>
        <X size={14} aria-hidden="true" />
      </IconButton>
    </div>
  );
}

function GroupEditor({ group, depth, properties, onChange, onRemove }: GroupEditorProps) {
  const t = useT();
  const first = properties[0];
  const replace = (index: number, item: Filter | FilterGroup): void =>
    onChange({
      ...group,
      items: group.items.map((existing, i) => (i === index ? item : existing)),
    });
  const remove = (index: number): void =>
    onChange({ ...group, items: group.items.filter((_, i) => i !== index) });
  return (
    <div
      className={styles['filterGroup']}
      data-nested={depth > 1 || undefined}
      role="group"
      aria-label={t('db.filter.group')}
    >
      {group.items.length > 1 ? (
        <label className={styles['formRow']}>
          <span className={styles['formLabel']}>{t('db.filter.mode')}</span>
          <select
            className={styles['select']}
            value={group.mode}
            onChange={(event) =>
              onChange({ ...group, mode: event.target.value === 'or' ? 'or' : 'and' })
            }
          >
            <option value="and">{t('db.filter.and')}</option>
            <option value="or">{t('db.filter.or')}</option>
          </select>
        </label>
      ) : null}
      {group.items.map((item, index) =>
        isFilterGroup(item) ? (
          <GroupEditor
            key={index}
            group={item}
            depth={depth + 1}
            properties={properties}
            onChange={(next) => replace(index, next)}
            onRemove={() => remove(index)}
          />
        ) : (
          <FilterRow
            key={index}
            filter={item}
            properties={properties}
            onChange={(next) => replace(index, next)}
            onRemove={() => remove(index)}
          />
        ),
      )}
      <div className={styles['filterActions']}>
        <Button
          size="sm"
          variant="ghost"
          disabled={!first}
          onClick={() =>
            first && onChange({ ...group, items: [...group.items, defaultFilterFor(first)] })
          }
        >
          <Plus size={14} aria-hidden="true" />
          {t('db.filter.add')}
        </Button>
        {depth < MAX_FILTER_DEPTH ? (
          <Button
            size="sm"
            variant="ghost"
            disabled={!first}
            onClick={() =>
              first &&
              onChange({
                ...group,
                items: [...group.items, { mode: 'or', items: [defaultFilterFor(first)] }],
              })
            }
          >
            <FolderPlus size={14} aria-hidden="true" />
            {t('db.filter.addGroup')}
          </Button>
        ) : null}
        {onRemove ? (
          <Button size="sm" variant="ghost" onClick={onRemove}>
            {t('db.filter.removeGroup')}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

export function FilterPopover({
  ctrl,
  open,
  onOpenChange,
}: {
  ctrl: DatabaseController;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}): ReactNode {
  const t = useT();
  const count = countFilters(ctrl.view.filter);
  return (
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      <Popover.Trigger asChild>
        <button
          type="button"
          className={styles['toolButton']}
          data-active={count > 0 || undefined}
          aria-label={count > 0 ? `${t('db.toolbar.filter')} (${count})` : t('db.toolbar.filter')}
        >
          <FilterIcon size={14} aria-hidden="true" />
          <span>{t('db.toolbar.filter')}</span>
          {count > 0 ? <span className={styles['badge']}>{count}</span> : null}
        </button>
      </Popover.Trigger>
      <Popover.Content label={t('db.filter.title')} className={styles['popoverWide']} align="end">
        <div className={styles['panel']}>
          {count === 0 && ctrl.view.filter.items.length === 0 ? (
            <p className={styles['hint']}>{t('db.filter.empty')}</p>
          ) : null}
          <GroupEditor
            group={ctrl.view.filter}
            depth={1}
            properties={ctrl.queryProperties}
            onChange={(next) => ctrl.updateView({ filter: next })}
          />
          {count > 0 ? (
            <div className={styles['panelFooter']}>
              <span />
              <button
                type="button"
                className={styles['linkButton']}
                onClick={() => ctrl.updateView({ filter: { mode: 'and', items: [] } })}
              >
                {t('db.filter.clear')}
              </button>
            </div>
          ) : null}
        </div>
      </Popover.Content>
    </Popover.Root>
  );
}
