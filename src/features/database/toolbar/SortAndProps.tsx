import { ArrowDownUp, Plus, SlidersHorizontal, X } from 'lucide-react';
import { useState } from 'react';
import { type Property, type PropType, type Sort } from '@/core/model/database';
import { useAddableTypes } from '../power/useAddableTypes';
import type { MessageKey } from '@/i18n';
import { useT } from '@/i18n/useT';
import { Button } from '@/ui/Button';
import { IconButton } from '@/ui/IconButton';
import { Popover } from '@/ui/Popover';
import { PROP_ICONS } from '../propIcons';
import { SortableList } from '../SortableList';
import type { DatabaseController } from '../useDatabase';
import styles from '../database.module.css';

/** Multi-level sort builder; criteria are reordered by drag or keyboard (Space, arrows, Space). */
export function SortPopover({ ctrl }: { ctrl: DatabaseController }) {
  const t = useT();
  const sorts = ctrl.view.sorts;
  const used = new Set(sorts.map((s) => s.propId));
  const next = ctrl.meta.properties.find((p) => !used.has(p.id));
  const set = (value: Sort[]): void => ctrl.updateView({ sorts: value });
  const nameOf = (propId: string): string =>
    ctrl.meta.properties.find((p) => p.id === propId)?.name ?? propId;
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button
          type="button"
          className={styles['toolButton']}
          data-active={sorts.length > 0 || undefined}
          aria-label={
            sorts.length > 0 ? `${t('db.toolbar.sort')} (${sorts.length})` : t('db.toolbar.sort')
          }
        >
          <ArrowDownUp size={14} aria-hidden="true" />
          <span>{t('db.toolbar.sort')}</span>
          {sorts.length > 0 ? <span className={styles['badge']}>{sorts.length}</span> : null}
        </button>
      </Popover.Trigger>
      <Popover.Content label={t('db.sort.title')} className={styles['popoverWide']} align="end">
        <div className={styles['panel']}>
          {sorts.length === 0 ? <p className={styles['hint']}>{t('db.sort.empty')}</p> : null}
          {sorts.length > 0 ? (
            <SortableList
              items={sorts}
              getId={(s) => s.propId}
              getName={(s) => nameOf(s.propId)}
              handleLabel={(s) => t('db.sort.move', { name: nameOf(s.propId) })}
              label={t('db.sort.title')}
              onReorder={set}
              renderItem={(sort) => (
                <div className={styles['sortFields']}>
                  <select
                    className={styles['select']}
                    aria-label={t('db.sort.property')}
                    value={sort.propId}
                    onChange={(event) =>
                      set(
                        sorts.map((s) =>
                          s.propId === sort.propId ? { ...s, propId: event.target.value } : s,
                        ),
                      )
                    }
                  >
                    {ctrl.meta.properties
                      .filter((p) => p.id === sort.propId || !used.has(p.id))
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                  </select>
                  <select
                    className={styles['select']}
                    aria-label={t('db.sort.direction')}
                    value={sort.dir}
                    onChange={(event) =>
                      set(
                        sorts.map((s) =>
                          s.propId === sort.propId
                            ? { ...s, dir: event.target.value === 'desc' ? 'desc' : 'asc' }
                            : s,
                        ),
                      )
                    }
                  >
                    <option value="asc">{t('db.sort.asc')}</option>
                    <option value="desc">{t('db.sort.desc')}</option>
                  </select>
                  <IconButton
                    label={t('db.sort.remove')}
                    size="sm"
                    tooltip={false}
                    onClick={() => set(sorts.filter((s) => s.propId !== sort.propId))}
                  >
                    <X size={14} aria-hidden="true" />
                  </IconButton>
                </div>
              )}
            />
          ) : null}
          <div className={styles['panelFooter']}>
            <Button
              size="sm"
              variant="ghost"
              disabled={!next}
              onClick={() => next && set([...sorts, { propId: next.id, dir: 'asc' }])}
            >
              <Plus size={14} aria-hidden="true" />
              {t('db.sort.add')}
            </Button>
            {sorts.length > 0 ? (
              <button type="button" className={styles['linkButton']} onClick={() => set([])}>
                {t('db.sort.clear')}
              </button>
            ) : null}
          </div>
        </div>
      </Popover.Content>
    </Popover.Root>
  );
}

/** Column visibility and order for the current view, plus wrap-cells and "new property". */
export function PropertiesPopover({ ctrl }: { ctrl: DatabaseController }) {
  const t = useT();
  const [newType, setNewType] = useState<PropType>('text');
  const addableTypes = useAddableTypes();
  const title = ctrl.meta.properties.find((p) => p.type === 'title');
  const visible = new Set(ctrl.view.visibleProps);
  const ordered: Property[] = [];
  const seen = new Set<string>(title ? [title.id] : []);
  for (const id of [...ctrl.view.propOrder, ...ctrl.meta.properties.map((p) => p.id)]) {
    const prop = ctrl.meta.properties.find((p) => p.id === id);
    if (prop && !seen.has(id)) {
      seen.add(id);
      ordered.push(prop);
    }
  }
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button
          type="button"
          className={styles['toolButton']}
          aria-label={t('db.toolbar.properties')}
        >
          <SlidersHorizontal size={14} aria-hidden="true" />
          <span>{t('db.toolbar.properties')}</span>
        </button>
      </Popover.Trigger>
      <Popover.Content label={t('db.props.title')} className={styles['popoverWide']} align="end">
        <div className={styles['panel']}>
          {title ? (
            <div className={styles['propRow']} data-locked="true">
              <span className={styles['dragSpacer']} />
              <span className={styles['propName']}>{title.name}</span>
              <span className={styles['muted']}>{t('db.props.locked')}</span>
            </div>
          ) : null}
          <SortableList
            items={ordered}
            getId={(p) => p.id}
            getName={(p) => p.name}
            handleLabel={(p) => t('db.props.move', { name: p.name })}
            label={t('db.props.title')}
            onReorder={(next) =>
              ctrl.updateView({ propOrder: next.map((p) => p.id) }, 'db.cmd.moveColumn')
            }
            renderItem={(prop) => {
              const Icon = PROP_ICONS[prop.type];
              return (
                <label className={styles['propRow']}>
                  <input
                    type="checkbox"
                    checked={visible.has(prop.id)}
                    aria-label={t('db.props.show', { name: prop.name })}
                    onChange={(event) => ctrl.setVisible(prop.id, event.target.checked)}
                  />
                  <Icon size={14} aria-hidden="true" className={styles['headerIcon']} />
                  <span className={styles['propName']} dir="auto">
                    {prop.name}
                  </span>
                </label>
              );
            }}
          />
          <label className={styles['check']}>
            <input
              type="checkbox"
              checked={ctrl.view.wrapCells}
              onChange={(event) => ctrl.updateView({ wrapCells: event.target.checked })}
            />
            {t('db.grid.wrap')}
          </label>
          <div className={styles['propNew']}>
            <select
              className={styles['select']}
              aria-label={t('db.props.newType')}
              value={newType}
              onChange={(event) => setNewType(event.target.value as PropType)}
            >
              {addableTypes.map((type) => (
                <option key={type} value={type}>
                  {t(`db.type.${type}` as MessageKey)}
                </option>
              ))}
            </select>
            <Button size="sm" variant="secondary" onClick={() => ctrl.addProperty(newType)}>
              <Plus size={14} aria-hidden="true" />
              {t('db.props.new')}
            </Button>
          </div>
        </div>
      </Popover.Content>
    </Popover.Root>
  );
}
