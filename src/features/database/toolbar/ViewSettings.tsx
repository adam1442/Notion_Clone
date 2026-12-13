import { LayoutPanelLeft } from 'lucide-react';
import { canGroupBy, type CardSize, type DateBucket, type Property } from '@/core/model/database';
import { groupPropertyOf } from '@/core/database/board';
import type { MessageKey } from '@/i18n';
import { useT } from '@/i18n/useT';
import { Popover } from '@/ui/Popover';
import { SegmentedControl } from '@/ui/SegmentedControl';
import { PROP_ICONS } from '../propIcons';
import { SortableList } from '../SortableList';
import type { DatabaseController } from '../useDatabase';
import styles from '../database.module.css';

const SIZES: readonly CardSize[] = ['S', 'M', 'L'];
const BUCKETS: readonly DateBucket[] = ['day', 'week', 'month'];
const MAX_PROPS = [1, 2, 3, 4, 5, 6] as const;

function Check({
  checked,
  label,
  onChange,
}: {
  checked: boolean;
  label: string;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className={styles['check']}>
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      {label}
    </label>
  );
}

/**
 * Per-view layout settings for board and list views (grouping, date buckets, hiding, card size,
 * cover, wrap, card properties). Everything is stored on the view, so each view keeps its own.
 */
export function ViewSettingsPopover({ ctrl }: { ctrl: DatabaseController }) {
  const t = useT();
  const { view, meta } = ctrl;
  const isBoard = view.type === 'board';
  const board = view.boardConfig;
  const list = view.listConfig;
  const shared = isBoard ? board : list;
  const groupProp = groupPropertyOf(meta, view);
  const groupable = meta.properties.filter((p) => canGroupBy(p.type));
  const patch = (value: Parameters<typeof ctrl.setBoardConfig>[0]): void =>
    isBoard ? ctrl.setBoardConfig(value) : ctrl.setListConfig(value);

  const cardIds = board?.cardProps ?? [];
  const candidates = meta.properties.filter((p) => p.type !== 'title' && p.id !== groupProp?.id);
  const ordered: Property[] = [
    ...cardIds.map((id) => candidates.find((p) => p.id === id)).filter((p): p is Property => !!p),
    ...candidates.filter((p) => !cardIds.includes(p.id)),
  ];

  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button type="button" className={styles['toolButton']} aria-label={t('db.vs.button')}>
          <LayoutPanelLeft size={14} aria-hidden="true" />
          <span>{t('db.vs.button')}</span>
        </button>
      </Popover.Trigger>
      <Popover.Content label={t('db.vs.title')} className={styles['popoverWide']} align="end">
        <div className={styles['panel']}>
          <label className={styles['formRow']}>
            <span className={styles['formLabel']}>{t('db.vs.groupBy')}</span>
            <select
              className={styles['select']}
              value={groupProp?.id ?? ''}
              onChange={(event) =>
                ctrl.setGroupBy(event.target.value === '' ? null : event.target.value)
              }
            >
              {isBoard && groupProp ? null : <option value="">{t('db.vs.none')}</option>}
              {groupable.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>

          {groupProp?.type === 'date' ? (
            <label className={styles['formRow']}>
              <span className={styles['formLabel']}>{t('db.vs.dateBucket')}</span>
              <select
                className={styles['select']}
                value={shared?.dateBucket ?? 'month'}
                onChange={(event) => patch({ dateBucket: event.target.value as DateBucket })}
              >
                {BUCKETS.map((bucket) => (
                  <option key={bucket} value={bucket}>
                    {t(`db.vs.bucket.${bucket}` as MessageKey)}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          {groupProp ? (
            <Check
              checked={shared?.hideNoValue === true}
              label={t('db.vs.hideNoValue')}
              onChange={(checked) => patch({ hideNoValue: checked })}
            />
          ) : null}
          {isBoard && groupProp ? (
            <Check
              checked={board?.hideEmptyGroups === true}
              label={t('db.vs.hideEmpty')}
              onChange={(checked) => ctrl.setBoardConfig({ hideEmptyGroups: checked })}
            />
          ) : null}

          {isBoard ? (
            <>
              <div className={styles['formRow']}>
                <span className={styles['formLabel']}>{t('db.vs.cardSize')}</span>
                <SegmentedControl<CardSize>
                  label={t('db.vs.cardSize')}
                  value={board?.cardSize ?? 'M'}
                  onValueChange={(cardSize) => ctrl.setBoardConfig({ cardSize })}
                  options={SIZES.map((size) => ({
                    value: size,
                    label: t(`db.vs.size.${size}` as MessageKey),
                  }))}
                />
              </div>
              <Check
                checked={board?.showCover === true}
                label={t('db.vs.cover')}
                onChange={(showCover) => ctrl.setBoardConfig({ showCover })}
              />
            </>
          ) : (
            <label className={styles['formRow']}>
              <span className={styles['formLabel']}>{t('db.vs.maxProps')}</span>
              <select
                className={styles['select']}
                value={list?.maxProps ?? 3}
                onChange={(event) => ctrl.setListConfig({ maxProps: Number(event.target.value) })}
              >
                {MAX_PROPS.map((count) => (
                  <option key={count} value={count}>
                    {t('db.vs.maxPropsValue', { count })}
                  </option>
                ))}
              </select>
            </label>
          )}
          <Check
            checked={view.wrapCells}
            label={t('db.vs.wrap')}
            onChange={(wrapCells) => ctrl.updateView({ wrapCells })}
          />

          {isBoard ? (
            <div className={styles['formRow']}>
              <span className={styles['formLabel']}>{t('db.vs.cardProps')}</span>
              <SortableList
                items={ordered}
                getId={(p) => p.id}
                getName={(p) => p.name}
                handleLabel={(p) => t('db.vs.move', { name: p.name })}
                label={t('db.vs.cardProps')}
                onReorder={(next) =>
                  ctrl.setBoardConfig({
                    cardProps: next.map((p) => p.id).filter((id) => cardIds.includes(id)),
                  })
                }
                renderItem={(prop) => {
                  const Icon = PROP_ICONS[prop.type];
                  return (
                    <label className={styles['propRow']}>
                      <input
                        type="checkbox"
                        checked={cardIds.includes(prop.id)}
                        aria-label={t('db.vs.show', { name: prop.name })}
                        onChange={(event) =>
                          ctrl.setBoardConfig({
                            cardProps: event.target.checked
                              ? [...cardIds, prop.id]
                              : cardIds.filter((id) => id !== prop.id),
                          })
                        }
                      />
                      <Icon size={14} aria-hidden="true" className={styles['headerIcon']} />
                      <span className={styles['propName']} dir="auto">
                        {prop.name}
                      </span>
                    </label>
                  );
                }}
              />
            </div>
          ) : null}
        </div>
      </Popover.Content>
    </Popover.Root>
  );
}
