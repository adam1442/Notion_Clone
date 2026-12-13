import type { Page } from '@/core/model/types';
import { getCellValue } from '@/core/query/values';
import { useT } from '@/i18n/useT';
import { ValueField } from './editors/ValueField';
import { PROP_ICONS } from './propIcons';
import type { DatabaseController } from './useDatabase';
import styles from './database.module.css';

/**
 * Property list of one row (peek panel and full-page row). Edits go through the database
 * controller, so they share the table's undo history and validation.
 */
export function RowProperties({ ctrl, row }: { ctrl: DatabaseController; row: Page }) {
  const t = useT();
  const properties = ctrl.properties.filter((p) => p.type !== 'title');
  // The stored row has no computed values; the controller's overlay row does.
  const shown = ctrl.liveRows.find((r) => r.id === row.id) ?? row;
  return (
    <dl className={styles['rowProps']} aria-label={t('db.row.properties')}>
      {properties.map((prop) => {
        const Icon = PROP_ICONS[prop.type];
        return (
          <div className={styles['rowProp']} key={prop.id}>
            <dt className={styles['rowPropLabel']}>
              <Icon size={14} aria-hidden="true" />
              <span dir="auto">{prop.name}</span>
            </dt>
            <dd className={styles['rowPropValue']}>
              <ValueField
                prop={prop}
                value={getCellValue(shown, prop)}
                label={prop.name}
                rowTitle={row.title}
                onChange={(value) => ctrl.setCell(row.id, prop.id, value)}
                onCreateOption={(name, multi) =>
                  ctrl.createOptionAndSelect(row.id, prop.id, name, multi)
                }
                onSetOptions={(options) => ctrl.setOptions(prop.id, options)}
                onIncludeTimeChange={(include) =>
                  ctrl.updateProperty(prop.id, { dateIncludeTime: include })
                }
              />
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
