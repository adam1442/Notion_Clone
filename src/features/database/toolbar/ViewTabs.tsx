/* eslint-disable jsx-a11y/interactive-supports-focus -- ARIA tablist: the tabs are the focusable (roving tabindex) elements; the list only handles their bubbled arrow keys. */
import {
  CalendarDays,
  ChartGantt,
  Copy,
  Kanban,
  LayoutGrid,
  LayoutList,
  MoreHorizontal,
  Plus,
  Table2,
  Trash2,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useState, type KeyboardEvent } from 'react';
import { useDirection, useT } from '@/i18n/useT';
import { pickGroupProperty } from '@/core/database/board';
import type { ViewType } from '@/core/model/database';
import { useFeaturesStore } from '@/store/featuresStore';
import { DropdownMenu } from '@/ui/DropdownMenu';
import { IconButton } from '@/ui/IconButton';
import { Popover } from '@/ui/Popover';
import { ConfirmDialog } from '../ConfirmDialog';
import type { DatabaseController } from '../useDatabase';
import styles from '../database.module.css';

const TYPE_ICONS: Record<ViewType, LucideIcon> = {
  table: Table2,
  board: Kanban,
  list: LayoutList,
  calendar: CalendarDays,
  gallery: LayoutGrid,
  timeline: ChartGantt,
};
const VIEW_TYPES: readonly ViewType[] = ['table', 'board', 'list', 'calendar', 'gallery', 'timeline'];

/** "+" menu: Table / Board / List. A board needs a select/status property: offer to create one. */
function AddViewMenu({ ctrl }: { ctrl: DatabaseController }) {
  const t = useT();
  const [offerStatus, setOfferStatus] = useState(false);
  const flags = useFeaturesStore((s) => s.flags);
  const create = (type: ViewType): void => {
    if (type === 'board' && !pickGroupProperty(ctrl.meta)) {
      setOfferStatus(true);
      return;
    }
    const id = ctrl.addView(type);
    if (id) ctrl.setActiveView(id);
  };
  return (
    <>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <IconButton label={t('db.view.add')} size="sm" tooltip={false}>
            <Plus size={14} aria-hidden="true" />
          </IconButton>
        </DropdownMenu.Trigger>
        <DropdownMenu.Content>
          {VIEW_TYPES.filter((type) => (type === 'calendar' || type === 'gallery' || type === 'timeline' ? flags[type] : true)).map((type) => {
            const Icon = TYPE_ICONS[type];
            return (
              <DropdownMenu.Item key={type} icon={<Icon size={14} />} onSelect={() => create(type)}>
                {t('db.view.addAs', { type: t(`db.view.type.${type}`) })}
              </DropdownMenu.Item>
            );
          })}
        </DropdownMenu.Content>
      </DropdownMenu.Root>
      <ConfirmDialog
        open={offerStatus}
        title={t('db.view.createStatus.title')}
        body={t('db.view.createStatus.body')}
        confirmLabel={t('db.view.createStatus.confirm')}
        onCancel={() => setOfferStatus(false)}
        onConfirm={() => {
          setOfferStatus(false);
          const id = ctrl.addBoardWithStatus();
          if (id) ctrl.setActiveView(id);
        }}
      />
    </>
  );
}

function ViewOptions({ ctrl }: { ctrl: DatabaseController }) {
  const t = useT();
  const [name, setName] = useState(ctrl.view.name);
  useEffect(() => setName(ctrl.view.name), [ctrl.view.name]);
  const commit = (): void => {
    if (name.trim() === '') setName(ctrl.view.name);
    else if (name.trim() !== ctrl.view.name) ctrl.renameView(ctrl.view.id, name);
  };
  const only = ctrl.meta.views.length <= 1;
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <IconButton
          label={t('db.view.options', { name: ctrl.view.name })}
          size="sm"
          tooltip={false}
        >
          <MoreHorizontal size={14} aria-hidden="true" />
        </IconButton>
      </Popover.Trigger>
      <Popover.Content
        label={t('db.view.options', { name: ctrl.view.name })}
        className={styles['popoverContent']}
      >
        <div className={styles['panel']}>
          <label className={styles['formRow']}>
            <span className={styles['formLabel']}>{t('db.view.rename')}</span>
            <input
              className={styles['panelInput']}
              value={name}
              dir="auto"
              onChange={(event) => setName(event.target.value)}
              onBlur={commit}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  commit();
                }
              }}
            />
          </label>
          <div className={styles['menuList']}>
            <button
              type="button"
              className={styles['menuButton']}
              onClick={() => {
                const id = ctrl.duplicateView(ctrl.view.id);
                if (id) ctrl.setActiveView(id);
              }}
            >
              <Copy size={14} aria-hidden="true" />
              {t('db.view.duplicate')}
            </button>
            <button
              type="button"
              className={`${styles['menuButton']} ${styles['dangerText']}`}
              disabled={only}
              title={only ? t('db.view.lastOne') : undefined}
              onClick={() => ctrl.deleteView(ctrl.view.id)}
            >
              <Trash2 size={14} aria-hidden="true" />
              {t('db.view.delete')}
            </button>
          </div>
        </div>
      </Popover.Content>
    </Popover.Root>
  );
}

/** View switcher as an ARIA tablist (roving tabindex, arrows mirror in RTL, Home/End). */
export function ViewTabs({ ctrl, panelId }: { ctrl: DatabaseController; panelId: string }) {
  const t = useT();
  const rtl = useDirection() === 'rtl';
  const views = ctrl.meta.views;
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const index = views.findIndex((v) => v.id === ctrl.view.id);
    const forward = rtl ? 'ArrowLeft' : 'ArrowRight';
    const back = rtl ? 'ArrowRight' : 'ArrowLeft';
    let next = -1;
    if (event.key === forward) next = (index + 1) % views.length;
    else if (event.key === back) next = (index - 1 + views.length) % views.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = views.length - 1;
    const target = views[next];
    if (!target) return;
    event.preventDefault();
    ctrl.setActiveView(target.id);
    requestAnimationFrame(() => document.getElementById(`${panelId}-tab-${target.id}`)?.focus());
  };
  return (
    <div className={styles['tabs']}>
      <div
        role="tablist"
        aria-label={t('db.view.tabs')}
        className={styles['tabList']}
        onKeyDown={onKeyDown}
      >
        {views.map((view) => {
          const selected = view.id === ctrl.view.id;
          const TypeIcon = TYPE_ICONS[view.type];
          return (
            <button
              key={view.id}
              type="button"
              role="tab"
              id={`${panelId}-tab-${view.id}`}
              aria-selected={selected}
              aria-controls={panelId}
              tabIndex={selected ? 0 : -1}
              className={styles['tab']}
              onClick={() => ctrl.setActiveView(view.id)}
            >
              <TypeIcon size={14} aria-hidden="true" />
              <span dir="auto">{view.name}</span>
            </button>
          );
        })}
      </div>
      <ViewOptions ctrl={ctrl} />
      <AddViewMenu ctrl={ctrl} />
    </div>
  );
}
