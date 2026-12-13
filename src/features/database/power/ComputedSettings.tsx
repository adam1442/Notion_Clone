import { useMemo, useState } from 'react';
import { ROLLUP_AGGS, type Property, type RollupAgg } from '@/core/model/database';
import type { MessageKey } from '@/i18n';
import { useT } from '@/i18n/useT';
import { useDatabaseStore } from '@/store/databaseStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { Button } from '@/ui/Button';
import type { DatabaseController } from '../useDatabase';
import styles from '../database.module.css';

/** Which aggregations make sense for a target property type. */
function aggsFor(type: Property['type'] | undefined): readonly RollupAgg[] {
  const common: RollupAgg[] = ['count', 'countValues', 'unique', 'showOriginal'];
  switch (type) {
    case 'number':
      return [...common, 'sum', 'avg', 'min', 'max', 'median'];
    case 'date':
    case 'createdTime':
    case 'updatedTime':
      return [...common, 'earliest', 'latest'];
    case 'checkbox':
      return [...common, 'percentChecked'];
    default:
      return common;
  }
}

/** Relation set-up, rollup configuration and the formula entry point inside the column menu. */
export function ComputedSettings({
  ctrl,
  prop,
  onEditFormula,
}: {
  ctrl: DatabaseController;
  prop: Property;
  onEditFormula: () => void;
}) {
  const t = useT();
  const pages = useWorkspaceStore((s) => s.pages);
  const metas = useDatabaseStore((s) => s.metas);
  const [target, setTarget] = useState('');
  const [twoWay, setTwoWay] = useState(true);

  const databases = useMemo(
    () => Object.values(pages).filter((p) => p.kind === 'database' && p.archivedAt === null),
    [pages],
  );
  const titleOf = (id: string): string => {
    const title = pages[id]?.title ?? '';
    return title.trim() === '' ? t('page.untitled') : title;
  };

  if (prop.type === 'formula') {
    return (
      <div className={styles['formRow']}>
        <Button size="sm" variant="secondary" onClick={onEditFormula}>
          {t('formula.edit')}
        </Button>
        {(prop.formula?.expression ?? '').trim() === '' ? (
          <p className={styles['hint']}>{t('formula.notSet')}</p>
        ) : (
          <code dir="ltr" className={styles['hint']}>
            {prop.formula?.expression}
          </code>
        )}
      </div>
    );
  }

  if (prop.type === 'relation') {
    if (prop.relation) {
      return (
        <p className={styles['hint']}>
          {t('rel.locked', { database: titleOf(prop.relation.targetDatabaseId) })}
        </p>
      );
    }
    return (
      <div className={styles['panel']}>
        <label className={styles['formRow']}>
          <span className={styles['formLabel']}>{t('rel.target')}</span>
          <select className={styles['select']} value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="">{t('rel.target.choose')}</option>
            {databases.map((db) => (
              <option key={db.id} value={db.id}>
                {titleOf(db.id)}
              </option>
            ))}
          </select>
        </label>
        {databases.length <= 1 ? <p className={styles['hint']}>{t('rel.target.none')}</p> : null}
        <label className={styles['check']}>
          <input type="checkbox" checked={twoWay} onChange={(e) => setTwoWay(e.target.checked)} />
          {t('rel.twoWay')}
        </label>
        <Button
          size="sm"
          variant="primary"
          disabled={target === ''}
          onClick={() => ctrl.configureRelation(prop.id, target, twoWay)}
        >
          {t('rel.create')}
        </Button>
      </div>
    );
  }

  if (prop.type === 'rollup') {
    const relations = ctrl.meta.properties.filter((p) => p.type === 'relation' && p.relation);
    const chosenRelation = relations.find((p) => p.id === prop.rollup?.relationPropId);
    const targetMeta = chosenRelation?.relation ? metas[chosenRelation.relation.targetDatabaseId] : undefined;
    const targetProp = targetMeta?.properties.find((p) => p.id === prop.rollup?.targetPropId);
    const aggs = aggsFor(targetProp?.type === 'rollup' || targetProp?.type === 'formula' ? targetProp.derivedType : targetProp?.type);
    if (relations.length === 0) return <p className={styles['hint']}>{t('rollup.noRelation')}</p>;

    const update = (patch: Partial<{ relationPropId: string; targetPropId: string; agg: RollupAgg }>): void => {
      const next = { relationPropId: '', targetPropId: '', agg: 'count' as RollupAgg, ...prop.rollup, ...patch };
      if (patch.relationPropId !== undefined && patch.relationPropId !== prop.rollup?.relationPropId) {
        next.targetPropId = '';
      }
      ctrl.setRollup(prop.id, next);
    };
    return (
      <div className={styles['panel']}>
        <label className={styles['formRow']}>
          <span className={styles['formLabel']}>{t('rollup.relation')}</span>
          <select
            className={styles['select']}
            value={prop.rollup?.relationPropId ?? ''}
            onChange={(e) => update({ relationPropId: e.target.value })}
          >
            <option value="">{t('rollup.choose')}</option>
            {relations.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label className={styles['formRow']}>
          <span className={styles['formLabel']}>{t('rollup.property')}</span>
          <select
            className={styles['select']}
            disabled={!targetMeta}
            value={prop.rollup?.targetPropId ?? ''}
            onChange={(e) => update({ targetPropId: e.target.value })}
          >
            <option value="">{t('rollup.choose')}</option>
            {(targetMeta?.properties ?? []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label className={styles['formRow']}>
          <span className={styles['formLabel']}>{t('rollup.agg')}</span>
          <select
            className={styles['select']}
            value={prop.rollup?.agg ?? 'count'}
            onChange={(e) => update({ agg: e.target.value as RollupAgg })}
          >
            {ROLLUP_AGGS.filter((agg) => aggs.includes(agg)).map((agg) => (
              <option key={agg} value={agg}>
                {t(`rollup.agg.${agg}` as MessageKey)}
              </option>
            ))}
          </select>
        </label>
      </div>
    );
  }
  return null;
}
