import {
  closestCenter,
  DndContext,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragMoveEvent,
} from '@dnd-kit/core';
import { horizontalListSortingStrategy, SortableContext, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ArrowLeft, ArrowRight, Columns2, MoreHorizontal, Pin, PinOff, Plus, X } from 'lucide-react';
import { useState, type KeyboardEvent } from 'react';
import * as T from '@/core/tabs/tabs';
import { DIRECTION } from '@/i18n';
import { useT } from '@/i18n/useT';
import { useSettingsStore } from '@/store/settingsStore';
import { useTabsStore } from '@/store/tabsStore';
import { useUiStore } from '@/store/uiStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { IconButton } from '@/ui/IconButton';
import { Popover } from '@/ui/Popover';
import { modKey } from '@/ui/platform';
import styles from './tabs.module.css';
import { titleOfPath, useTabActions } from './useTabActions';

const tabDomId = (id: string): string => `daftar-tab-${id}`;

interface TabItemProps {
  tab: T.Tab;
  title: string;
  active: boolean;
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
}

function TabItem({ tab, title, active, onKeyDown }: TabItemProps) {
  const t = useT();
  const actions = useTabActions();
  const { attributes: _a11yAttributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: tab.id });
  void _a11yAttributes; // dnd-kit's role/tabindex attributes would override the ARIA tab pattern, so only listeners are used.
  return (
    <div
      ref={setNodeRef}
      className={styles['tabWrap']}
      role="presentation"
      data-active={active || undefined}
      data-pinned={tab.pinned || undefined}
      data-dragging={isDragging || undefined}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      {...listeners}
    >
      <button
        type="button"
        role="tab"
        id={tabDomId(tab.id)}
        className={styles['tab']}
        aria-selected={active}
        aria-controls="main"
        tabIndex={active ? 0 : -1}
        title={title}
        onClick={() => actions.activate(tab.id)}
        onAuxClick={(event) => {
          if (event.button === 1) {
            event.preventDefault();
            actions.close(tab.id);
          }
        }}
        onKeyDown={onKeyDown}
      >
        {tab.pinned ? <Pin size={12} aria-hidden="true" /> : null}
        <span className={styles['tabTitle']} dir="auto">
          {tab.pinned ? <span className="sr-only">{t('tabs.pinned', { title })}</span> : null}
          <span aria-hidden={tab.pinned || undefined}>{title}</span>
        </span>
      </button>
      {tab.pinned ? null : (
        <button
          type="button"
          className={styles['close']}
          // A pointer convenience only: keeping a button inside role=tablist breaks the ARIA tab pattern, so it
          // is hidden from assistive technology. Keyboard/AT equivalents: Delete on the tab, "Close tab" in the menu.
          tabIndex={-1}
          aria-hidden="true"
          onClick={() => actions.close(tab.id)}
        >
          <X size={12} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

/** Tabs with the ARIA tablist pattern: roving tabindex, automatic activation, Home/End, Delete closes. */
export function TabBar() {
  const t = useT();
  const state = useTabsStore((s) => s.state);
  useWorkspaceStore((s) => s.pages); // titles follow page renames
  const language = useSettingsStore((s) => s.language);
  const actions = useTabActions();
  const [edge, setEdge] = useState<DOMRect | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const active = T.activeTab(state);
  const rtl = DIRECTION[language] === 'rtl';
  const activeTitle = titleOfPath(T.currentPath(active));

  const overSplitEdge = (event: DragMoveEvent | DragEndEvent): DOMRect | null => {
    const origin = event.activatorEvent;
    const main = document.getElementById('main');
    if (!main || !(origin instanceof PointerEvent)) return null;
    const rect = main.getBoundingClientRect();
    const x = origin.clientX + event.delta.x;
    const y = origin.clientY + event.delta.y;
    const distance = rtl ? x - rect.left : rect.right - x;
    const inside = y >= rect.top && y <= rect.bottom && distance >= 0;
    return inside && distance <= Math.max(96, rect.width * 0.15) ? rect : null;
  };

  const onDragEnd = (event: DragEndEvent): void => {
    const dropRect = overSplitEdge(event);
    setEdge(null);
    const dragged = state.tabs.find((tab) => tab.id === event.active.id);
    if (dropRect && dragged) {
      actions.openSplit(T.currentPath(dragged));
      return;
    }
    const from = state.tabs.findIndex((tab) => tab.id === event.active.id);
    const to = state.tabs.findIndex((tab) => tab.id === event.over?.id);
    if (from >= 0 && to >= 0 && from !== to) actions.move(from, to);
  };

  const onTabKeyDown = (tab: T.Tab) => (event: KeyboardEvent<HTMLButtonElement>) => {
    const index = state.tabs.findIndex((x) => x.id === tab.id);
    const step = (event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0) * (rtl ? -1 : 1);
    if (step !== 0 && event.shiftKey && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      const to = Math.max(0, Math.min(state.tabs.length - 1, index + step));
      actions.move(index, to);
      const title = titleOfPath(T.currentPath(tab));
      useUiStore.getState().announce(t('tabs.moved', { title, n: to + 1, total: state.tabs.length }));
      requestAnimationFrame(() => document.getElementById(tabDomId(tab.id))?.focus());
      return;
    }
    let target: T.Tab | undefined;
    if (step !== 0) target = state.tabs[(index + step + state.tabs.length) % state.tabs.length];
    else if (event.key === 'Home') target = state.tabs[0];
    else if (event.key === 'End') target = state.tabs[state.tabs.length - 1];
    else if (event.key === 'Delete') {
      event.preventDefault();
      actions.close(tab.id);
      return;
    }
    if (!target) return;
    event.preventDefault();
    actions.activate(target.id);
    requestAnimationFrame(() => document.getElementById(tabDomId(target.id))?.focus());
  };

  return (
    <div className={styles['bar']} data-chrome data-print-hide>
      <IconButton
        label={t('tabs.back')}
        shortcut="Alt+←"
        size="sm"
        disabled={!T.canGoBack(active)}
        onClick={actions.back}
      >
        <ArrowLeft size={14} aria-hidden="true" className="flip-rtl" />
      </IconButton>
      <IconButton
        label={t('tabs.forward')}
        shortcut="Alt+→"
        size="sm"
        disabled={!T.canGoForward(active)}
        onClick={actions.forward}
      >
        <ArrowRight size={14} aria-hidden="true" className="flip-rtl" />
      </IconButton>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragMove={(event) => setEdge(overSplitEdge(event))}
        onDragEnd={onDragEnd}
        onDragCancel={() => setEdge(null)}
      >
        <SortableContext items={state.tabs.map((tab) => tab.id)} strategy={horizontalListSortingStrategy}>
          <div role="tablist" aria-label={t('tabs.label')} className={styles['list']}>
            {state.tabs.map((tab) => (
              <TabItem
                key={tab.id}
                tab={tab}
                title={titleOfPath(T.currentPath(tab))}
                active={tab.id === state.activeId}
                onKeyDown={onTabKeyDown(tab)}
              />
            ))}
          </div>
        </SortableContext>
      </DndContext>
      {edge ? (
        <div
          className={styles['dropHint']}
          aria-hidden="true"
          style={{
            insetBlockStart: edge.top,
            blockSize: edge.height,
            insetInlineEnd: rtl ? edge.left : window.innerWidth - edge.right,
            inlineSize: Math.max(96, edge.width * 0.15),
          }}
        >
          {t('split.dropHint')}
        </div>
      ) : null}
      <IconButton label={t('tabs.new')} shortcut={`${modKey()}T`} size="sm" onClick={actions.newTab}>
        <Plus size={14} aria-hidden="true" />
      </IconButton>
      <Popover.Root>
        <Popover.Trigger asChild>
          <IconButton label={t('tabs.menu', { title: activeTitle })} size="sm">
            <MoreHorizontal size={14} aria-hidden="true" />
          </IconButton>
        </Popover.Trigger>
        <Popover.Content label={t('tabs.menu', { title: activeTitle })} align="end" className={styles['menu']}>
          <Popover.Close asChild>
            <button type="button" className={styles['menuItem']} onClick={() => actions.pin(active.id, !active.pinned)}>
              {active.pinned ? <PinOff size={14} aria-hidden="true" /> : <Pin size={14} aria-hidden="true" />}
              {active.pinned ? t('tabs.unpin') : t('tabs.pin')}
            </button>
          </Popover.Close>
          <Popover.Close asChild>
            <button
              type="button"
              className={styles['menuItem']}
              onClick={() => (active.split ? actions.closeSplit() : actions.openSplit(T.currentPath(active)))}
            >
              <Columns2 size={14} aria-hidden="true" />
              {active.split ? t('tabs.closeSplit') : t('tabs.openSplit')}
            </button>
          </Popover.Close>
          <Popover.Close asChild>
            <button type="button" className={styles['menuItem']} onClick={() => actions.close(active.id)}>
              <X size={14} aria-hidden="true" />
              {t('tabs.close', { title: activeTitle })}
            </button>
          </Popover.Close>
          <Popover.Close asChild>
            <button
              type="button"
              className={styles['menuItem']}
              disabled={state.tabs.length < 2}
              onClick={() => actions.closeOthers(active.id)}
            >
              <X size={14} aria-hidden="true" />
              {t('tabs.closeOthers')}
            </button>
          </Popover.Close>
        </Popover.Content>
      </Popover.Root>
    </div>
  );
}
