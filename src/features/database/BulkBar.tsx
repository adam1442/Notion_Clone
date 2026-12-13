import { Copy, PencilLine, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { isReadOnlyType } from '@/core/model/database';
import type { ID, PropValue } from '@/core/model/types';
import { useT } from '@/i18n/useT';
import { Button } from '@/ui/Button';
import { Popover } from '@/ui/Popover';
import { ValueField } from './editors/ValueField';
import type { DatabaseController } from './useDatabase';
import styles from './database.module.css';

/** Actions for the checkbox-selected rows: set a property on all, duplicate, delete (undoable). */
export function BulkBar({
  ctrl,
  selected,
  onClear,
}: {
  ctrl: DatabaseController;
  selected: ReadonlySet<ID>;
  onClear: () => void;
}) {
  const t = useT();
  const writable = ctrl.meta.properties.filter((p) => !isReadOnlyType(p.type));
  const [propId, setPropId] = useState<ID>(writable[0]?.id ?? '');
  const [value, setValue] = useState<PropValue>(null);
  const [open, setOpen] = useState(false);
  const prop = writable.find((p) => p.id === propId) ?? writable[0];
  const ids = [...selected];

  return (
    <div className={styles['bulkBar']} role="toolbar" aria-label={t('db.bulk.toolbar')}>
      <span className={styles['bulkCount']}>{t('db.bulk.selected', { count: selected.size })}</span>
      <Popover.Root open={open} onOpenChange={setOpen}>
        <Popover.Trigger asChild>
          <Button size="sm" variant="secondary">
            <PencilLine size={14} aria-hidden="true" />
            {t('db.bulk.set')}
          </Button>
        </Popover.Trigger>
        <Popover.Content
          label={t('db.bulk.setTitle', { count: selected.size })}
          className={styles['popoverContent']}
        >
          <div className={styles['panel']}>
            <label className={styles['formRow']}>
              <span className={styles['formLabel']}>{t('db.bulk.property')}</span>
              <select
                className={styles['select']}
                value={prop?.id ?? ''}
                onChange={(event) => {
                  setPropId(event.target.value);
                  setValue(null);
                }}
              >
                {writable.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            {prop ? (
              <div className={styles['formRow']}>
                <span className={styles['formLabel']}>{t('db.filter.value')}</span>
                <ValueField
                  key={prop.id}
                  prop={prop}
                  value={value}
                  label={prop.name}
                  onChange={setValue}
                  onSetOptions={(options) => ctrl.setOptions(prop.id, options)}
                />
              </div>
            ) : null}
            <div className={styles['panelFooter']}>
              <span />
              <Button
                size="sm"
                variant="primary"
                onClick={() => {
                  if (prop) ctrl.setCells(ids, prop.id, value);
                  setOpen(false);
                }}
              >
                {t('db.bulk.apply')}
              </Button>
            </div>
          </div>
        </Popover.Content>
      </Popover.Root>
      <Button
        size="sm"
        variant="secondary"
        onClick={() => {
          ctrl.duplicateRows(ids);
          onClear();
        }}
      >
        <Copy size={14} aria-hidden="true" />
        {t('db.bulk.duplicate')}
      </Button>
      <Button
        size="sm"
        variant="secondary"
        onClick={() => {
          ctrl.deleteRows(ids);
          onClear();
        }}
      >
        <Trash2 size={14} aria-hidden="true" />
        {t('db.bulk.delete')}
      </Button>
      <Button size="sm" variant="ghost" onClick={onClear}>
        <X size={14} aria-hidden="true" />
        {t('db.bulk.clear')}
      </Button>
    </div>
  );
}
