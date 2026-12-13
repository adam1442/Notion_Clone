import { REMINDER_OFFSETS } from '@/core/dates/mention';
import { reminderOffsetKey } from '@/features/reminders/offsets';
import {
  ArrowDownAZ,
  ArrowLeftToLine,
  ArrowRightToLine,
  ArrowUpAZ,
  Copy,
  EyeOff,
  Filter,
  Minus,
  Plus,
  Settings2,
  Trash2,
} from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { clampWidth, DEFAULT_COLUMN_WIDTH } from '@/core/database/defaults';
import { defaultFilterFor } from '@/core/query/filter';
import {
  hasOptions,
  PROP_TYPES,
  type NumberFormat,
  type Property,
  type PropType,
} from '@/core/model/database';
import type { MessageKey } from '@/i18n';
import { useT } from '@/i18n/useT';
import { Popover } from '@/ui/Popover';
import { ConfirmDialog } from '../ConfirmDialog';
import { ComputedSettings } from '../power/ComputedSettings';
import { FormulaEditor } from '../power/FormulaEditor';
import { OptionsEditor } from '../editors/OptionsEditor';
import type { DatabaseController } from '../useDatabase';
import styles from '../database.module.css';

/** Index in the view's *full* column order (hidden columns included) of the visible column `id`. */
export function fullOrderIndex(ctrl: DatabaseController, id: string): number {
  const title = ctrl.meta.properties.find((p) => p.type === 'title')?.id;
  const order = [...ctrl.view.propOrder, ...ctrl.meta.properties.map((p) => p.id)].filter(
    (value, i, all) => all.indexOf(value) === i && value !== title,
  );
  return order.indexOf(id);
}

/** Moves a column one visible position earlier (-1) or later (+1). Returns the new visible index. */
export function moveColumnBy(
  ctrl: DatabaseController,
  propId: string,
  delta: -1 | 1,
): number | null {
  const visible = ctrl.columns.filter((p) => p.type !== 'title');
  const at = visible.findIndex((p) => p.id === propId);
  const neighbour = visible[at + delta];
  if (at < 0 || !neighbour) return null;
  ctrl.moveProperty(propId, fullOrderIndex(ctrl, neighbour.id));
  return at + delta;
}

export function resizeColumnBy(ctrl: DatabaseController, prop: Property, delta: number): void {
  ctrl.setPropertyWidth(prop.id, clampWidth((prop.width ?? DEFAULT_COLUMN_WIDTH) + delta));
}

export interface ColumnPopoverProps {
  ctrl: DatabaseController;
  prop: Property;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenFilter: () => void;
  /** Where focus goes when the popover closes (the owning header cell). */
  onCloseFocus?: () => void;
  children: ReactNode;
}

/**
 * Per-column settings: rename, type, number/date options, sort, filter, hide, duplicate, move,
 * resize and delete. A popover of ordinary form controls and buttons (Tab order, no menu typeahead
 * conflicts with the name field), anchored to the header cell; focus returns to the cell on close.
 */
export function ColumnPopover({
  ctrl,
  prop,
  open,
  onOpenChange,
  onOpenFilter,
  onCloseFocus,
  children,
}: ColumnPopoverProps) {
  const t = useT();
  const [name, setName] = useState(prop.name);
  const [mode, setMode] = useState<'menu' | 'options'>('menu');
  const [pendingType, setPendingType] = useState<{ type: PropType; lossy: number } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [formulaOpen, setFormulaOpen] = useState(false);
  const isTitle = prop.type === 'title';
  const sorted = ctrl.view.sorts.find((s) => s.propId === prop.id)?.dir;

  useEffect(() => setName(prop.name), [prop.name, open]);
  useEffect(() => {
    if (!open) setMode('menu');
  }, [open]);

  const commitName = (): void => {
    const trimmed = name.trim();
    if (trimmed === '') setName(prop.name);
    else if (trimmed !== prop.name) ctrl.updateProperty(prop.id, { name: trimmed });
  };
  const close = (): void => onOpenChange(false);

  const sort = (dir: 'asc' | 'desc'): void => {
    ctrl.updateView({ sorts: [{ propId: prop.id, dir }] }, 'db.cmd.editView');
    close();
  };

  const changeType = (type: PropType): void => {
    const lossy = ctrl.previewConversion(prop.id, type);
    if (lossy === null) return;
    if (lossy > 0) setPendingType({ type, lossy });
    else ctrl.convertProperty(prop.id, type);
  };

  const action = (icon: ReactNode, label: string, run: () => void, disabled = false) => (
    <button type="button" className={styles['menuButton']} disabled={disabled} onClick={run}>
      {icon}
      {label}
    </button>
  );

  return (
    <>
      <Popover.Root open={open} onOpenChange={onOpenChange}>
        <Popover.Anchor asChild>{children}</Popover.Anchor>
        <Popover.Content
          label={t('db.grid.columnMenu', { name: prop.name })}
          className={styles['popoverContent']}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            onCloseFocus?.();
          }}
        >
          {mode === 'options' ? (
            <OptionsEditor
              prop={prop}
              onChange={(options) => ctrl.setOptions(prop.id, options)}
              onBack={() => setMode('menu')}
            />
          ) : (
            <div className={styles['panel']}>
              <label className={styles['formRow']}>
                <span className={styles['formLabel']}>{t('db.col.name')}</span>
                <input
                  className={styles['panelInput']}
                  value={name}
                  dir="auto"
                  onChange={(event) => setName(event.target.value)}
                  onBlur={commitName}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      commitName();
                    }
                  }}
                />
              </label>
              <label className={styles['formRow']}>
                <span className={styles['formLabel']}>{t('db.col.type')}</span>
                <select
                  className={styles['select']}
                  value={prop.type}
                  disabled={isTitle}
                  onChange={(event) => changeType(event.target.value as PropType)}
                >
                  {PROP_TYPES.filter((type) =>
                    type === prop.type ? true : type !== 'title' && type !== 'relation' && type !== 'rollup' && type !== 'formula',
                  ).map((type) => (
                    <option key={type} value={type}>
                      {t(`db.type.${type}` as MessageKey)}
                    </option>
                  ))}
                </select>
              </label>
              {isTitle ? <p className={styles['hint']}>{t('db.col.titleLocked')}</p> : null}
              {prop.type === 'relation' || prop.type === 'rollup' || prop.type === 'formula' ? (
                <ComputedSettings
                  ctrl={ctrl}
                  prop={prop}
                  onEditFormula={() => {
                    close();
                    setFormulaOpen(true);
                  }}
                />
              ) : null}
              {prop.type === 'number' ? (
                <label className={styles['formRow']}>
                  <span className={styles['formLabel']}>{t('db.col.numberFormat')}</span>
                  <select
                    className={styles['select']}
                    value={prop.numberFormat ?? 'plain'}
                    onChange={(event) =>
                      ctrl.updateProperty(prop.id, {
                        numberFormat: event.target.value as NumberFormat,
                      })
                    }
                  >
                    {(['plain', 'percent', 'currency'] as const).map((format) => (
                      <option key={format} value={format}>
                        {t(`db.num.${format}` as MessageKey)}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              {prop.type === 'date' ? (
                <label className={styles['check']}>
                  <input
                    type="checkbox"
                    checked={prop.dateIncludeTime === true}
                    onChange={(event) =>
                      ctrl.updateProperty(prop.id, { dateIncludeTime: event.target.checked })
                    }
                  />
                  {t('db.col.includeTime')}
                </label>
              ) : null}
              {prop.type === 'date' ? (
                <label className={styles['formRow']}>
                  <span className={styles['formLabel']}>{t('db.col.reminder')}</span>
                  <select
                    className={styles['select']}
                    value={prop.reminderMinutes === undefined ? '' : String(prop.reminderMinutes)}
                    onChange={(event) =>
                      ctrl.updateProperty(prop.id, {
                        reminderMinutes: event.target.value === '' ? undefined : Number(event.target.value),
                      })
                    }
                  >
                    <option value="">{t('ed.date.remind.none')}</option>
                    {REMINDER_OFFSETS.map((minutes) => (
                      <option key={minutes} value={minutes}>
                        {t(reminderOffsetKey(minutes))}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              <div className={styles['menuList']}>
                {hasOptions(prop.type)
                  ? action(
                      <Settings2 size={14} aria-hidden="true" />,
                      t('db.col.editOptions'),
                      () => setMode('options'),
                    )
                  : null}
                {action(<ArrowUpAZ size={14} aria-hidden="true" />, t('db.col.sortAsc'), () =>
                  sort('asc'),
                )}
                {action(<ArrowDownAZ size={14} aria-hidden="true" />, t('db.col.sortDesc'), () =>
                  sort('desc'),
                )}
                {sorted ? (
                  <span className="sr-only">
                    {t(sorted === 'asc' ? 'db.sort.asc' : 'db.sort.desc')}
                  </span>
                ) : null}
                {action(<Filter size={14} aria-hidden="true" />, t('db.col.filter'), () => {
                  ctrl.updateView({
                    filter: {
                      ...ctrl.view.filter,
                      items: [...ctrl.view.filter.items, defaultFilterFor(prop)],
                    },
                  });
                  close();
                  onOpenFilter();
                })}
                {!isTitle
                  ? action(<EyeOff size={14} aria-hidden="true" />, t('db.col.hide'), () => {
                      ctrl.setVisible(prop.id, false);
                      close();
                    })
                  : null}
                {action(<Copy size={14} aria-hidden="true" />, t('db.col.duplicate'), () => {
                  ctrl.duplicateProperty(prop.id);
                  close();
                })}
                {!isTitle
                  ? action(
                      <ArrowLeftToLine size={14} aria-hidden="true" className="flip-rtl" />,
                      t('db.col.moveStart'),
                      () => moveColumnBy(ctrl, prop.id, -1),
                    )
                  : null}
                {!isTitle
                  ? action(
                      <ArrowRightToLine size={14} aria-hidden="true" className="flip-rtl" />,
                      t('db.col.moveEnd'),
                      () => moveColumnBy(ctrl, prop.id, 1),
                    )
                  : null}
                {action(<Plus size={14} aria-hidden="true" />, t('db.col.widen'), () =>
                  resizeColumnBy(ctrl, prop, 40),
                )}
                {action(<Minus size={14} aria-hidden="true" />, t('db.col.narrow'), () =>
                  resizeColumnBy(ctrl, prop, -40),
                )}
                {!isTitle ? (
                  <button
                    type="button"
                    className={`${styles['menuButton']} ${styles['dangerText']}`}
                    onClick={() => setConfirmDelete(true)}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                    {t('db.col.delete')}
                  </button>
                ) : null}
              </div>
            </div>
          )}
        </Popover.Content>
      </Popover.Root>
      <ConfirmDialog
        open={pendingType !== null}
        title={t('db.confirm.convertTitle', {
          type: pendingType ? t(`db.type.${pendingType.type}` as MessageKey) : '',
        })}
        body={t('db.confirm.convertBody', { count: pendingType?.lossy ?? 0 })}
        confirmLabel={t('db.confirm.convert')}
        onCancel={() => setPendingType(null)}
        onConfirm={() => {
          if (pendingType) ctrl.convertProperty(prop.id, pendingType.type);
          setPendingType(null);
        }}
      />
      <ConfirmDialog
        open={confirmDelete}
        title={t('db.confirm.deleteTitle', { name: prop.name })}
        body={t('db.confirm.deleteBody')}
        confirmLabel={t('db.confirm.delete')}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => {
          setConfirmDelete(false);
          close();
          ctrl.deleteProperty(prop.id);
        }}
      />
      {prop.type === 'formula' ? (
        <FormulaEditor ctrl={ctrl} prop={prop} open={formulaOpen} onOpenChange={setFormulaOpen} />
      ) : null}
    </>
  );
}
