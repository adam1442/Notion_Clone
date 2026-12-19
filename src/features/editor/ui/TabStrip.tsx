import { executeAction, shortcutOf } from '@/actions/registry';
import { highlightMenuItems } from '@/features/diagnostics/highlightMenu';
import { decorationFor, useDecorationVersion } from '@/features/explorer/decorations';
import { memo, useEffect, useMemo, useRef, useState, type DragEvent, type MouseEvent as ReactMouseEvent } from 'react';
import { basename, dirname } from '@/platform/path';
import { FileIcon } from '@/ui/icons/FileIcon';
import { UiIcon } from '@/ui/icons/UiIcon';
import { menuSeparator, showContextMenu, showMenuBelow, type MenuItem } from '@/ui/menuStore';
import { docKey, useDocs } from '../service/documents';
import { EditorService } from '../service/EditorService';
import { groupsActions, leaves, useGroups, type TabModel } from '../service/groupsStore';
import { writeClipboard } from '@/ui/clipboard';

export const TAB_DRAG_MIME = 'application/x-kekenik-tab';

interface TabProps {
  groupId: number;
  tab: TabModel;
  index: number;
  active: boolean;
  hint: string | null;
  dropBefore: boolean;
  dropAfter: boolean;
  onContextMenu(e: ReactMouseEvent, tab: TabModel): void;
}

const Tab = memo(function Tab({ groupId, tab, index, active, hint, dropBefore, dropAfter, onContextMenu }: TabProps) {
  const dirty = useDocs((s) => s.docs[docKey(tab.path)]?.dirty ?? false);
  const external = useDocs((s) => s.docs[docKey(tab.path)]?.external ?? 'none');
  const name = basename(tab.path);
  useDecorationVersion((s) => s.version);
  const deco = decorationFor(tab.path);
  const onDragStart = (e: DragEvent): void => {
    e.dataTransfer.setData(TAB_DRAG_MIME, JSON.stringify({ groupId, path: tab.path }));
    e.dataTransfer.effectAllowed = 'move';
  };
  return (
    <div
      role="tab"
      aria-selected={active}
      tabIndex={-1}
      draggable
      data-tab-index={index}
      data-path={tab.path}
      className={`kk-tab${active ? ' active' : ''}${tab.pinned ? ' pinned' : ''}${dirty ? ' dirty' : ''}${external === 'deleted' ? ' deleted' : ''}${dropBefore ? ' drop-before' : ''}${dropAfter ? ' drop-after' : ''}`}
      data-tooltip={tab.pinned ? `${name} (pinned)` : tab.path}
      data-tooltip-side="bottom"
      onDragStart={onDragStart}
      onMouseDown={(e) => {
        if (e.button === 1) {
          e.preventDefault();
          void EditorService.closeTab(tab.path, groupId);
        } else if (e.button === 0) groupsActions.activateTab(groupId, tab.path);
      }}
      onDoubleClick={() => groupsActions.setPinned(groupId, tab.path, !tab.pinned)}
      onContextMenu={(e) => onContextMenu(e, tab)}
    >
      <FileIcon name={name} size={16} />
      {!tab.pinned && (
        <span className="kk-tab-name" data-deco={deco?.color}>
          {name}
          {hint && <span className="kk-tab-hint">{hint}</span>}
        </span>
      )}
      {tab.pinned ? (
        <span className="kk-tab-pin" aria-hidden>
          {dirty ? '●' : '⌖'}
        </span>
      ) : (
        <button
          className="kk-tab-close"
          aria-label={`Close ${name}`}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            void EditorService.closeTab(tab.path, groupId);
          }}
        >
          {dirty && <span className="kk-dot" />}
          <UiIcon name="close" size={12} className="kk-x" />
        </button>
      )}
    </div>
  );
});

export function TabStrip({ groupId, tabs, active }: { groupId: number; tabs: TabModel[]; active: string | null }) {
  const scroller = useRef<HTMLDivElement>(null);
  const overflowBtn = useRef<HTMLButtonElement>(null);
  const [drop, setDrop] = useState<number | null>(null);
  const hasClosed = useGroups((s) => s.closed.length > 0);
  const groupCount = useGroups((s) => leaves(s.layout).length);
  const allTabs = useGroups((s) => s.groups);

  // Directory hints only when two open tabs share a file name.
  const hints = useMemo(() => {
    const counts = new Map<string, number>();
    for (const g of Object.values(allTabs)) for (const t of g.tabs) counts.set(basename(t.path).toLowerCase(), (counts.get(basename(t.path).toLowerCase()) ?? 0) + 1);
    const out = new Map<string, string | null>();
    for (const t of tabs) out.set(t.path, (counts.get(basename(t.path).toLowerCase()) ?? 0) > 1 ? basename(dirname(t.path)) : null);
    return out;
  }, [allTabs, tabs]);

  useEffect(() => {
    scroller.current?.querySelector<HTMLElement>('.kk-tab.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [active, tabs.length]);

  const tabMenu = (e: ReactMouseEvent, tab: TabModel): void => {
    const i = tabs.findIndex((t) => t.path === tab.path);
    const others = tabs.filter((t) => t.path !== tab.path && !t.pinned);
    const right = tabs.slice(i + 1).filter((t) => !t.pinned);
    const closeMany = (list: TabModel[]): void => void EditorService.closeTabs(list.map((t) => ({ path: t.path, groupId })));
    const splitMenu = (dir: 'row' | 'column') => (): void => {
      groupsActions.activateTab(groupId, tab.path);
      if (groupsActions.split(groupId, dir, tab.path) === null) EditorService.split(groupId, dir);
    };
    const items: MenuItem[] = [
      { id: 'close', label: 'Close', shortcut: 'Ctrl+F4', run: () => void EditorService.closeTab(tab.path, groupId) },
      { id: 'others', label: 'Close Other Tabs', disabled: others.length === 0, run: () => closeMany(others) },
      { id: 'all', label: 'Close All Tabs', run: () => closeMany(tabs.filter((t) => !t.pinned)) },
      { id: 'right', label: 'Close Tabs to the Right', disabled: right.length === 0, run: () => closeMany(right) },
      menuSeparator('s1'),
      { id: 'pin', label: tab.pinned ? 'Unpin Tab' : 'Pin Tab', run: () => groupsActions.setPinned(groupId, tab.path, !tab.pinned) },
      menuSeparator('s2'),
      { id: 'sr', label: 'Split Right', disabled: groupCount >= 4, run: splitMenu('row') },
      { id: 'sd', label: 'Split Down', disabled: groupCount >= 4, run: splitMenu('column') },
      menuSeparator('s3'),
      { id: 'cp', label: 'Copy Path', run: () => void writeClipboard(tab.path) },
      { id: 'crp', label: 'Copy Relative Path', run: () => void writeClipboard(EditorService.relativePath(tab.path)) },
      { id: 'reveal', label: 'Reveal in Explorer', run: () => EditorService.revealInExplorer(tab.path) },
      ...(/\.(xaml|cs)$/i.test(tab.path) ? [{ id: 'goto-related', label: 'Go to Related (XAML / Code-Behind / ViewModel)…', run: () => { groupsActions.activateTab(groupId, tab.path); void executeAction('xaml.goToRelated'); } }] : []),
      ...(/\.xaml$/i.test(tab.path) ? [
        { id: 'xaml-preview', label: 'Preview XAML', shortcut: shortcutOf('xaml.preview.open'), run: () => void executeAction('xaml.preview.open', { path: tab.path }) },
        { id: 'xaml-regen', label: 'Regenerate XAML Code', run: () => void executeAction('xaml.regenerateGeneratedCode', { path: tab.path }) },
      ] : []),
      { id: 'git', label: 'Git', submenu: [
        { id: 'git-hist', label: 'Show History', run: () => void executeAction('git.historyPath', { path: tab.path }) },
        { id: 'git-ann', label: 'Annotate with Git Blame', run: () => void executeAction('git.annotatePath', { path: tab.path }) },
        { id: 'git-cmp', label: 'Compare with Branch or Revision…', run: () => void executeAction('diff.compareWith', { path: tab.path }) },
        { id: 'git-rb', label: 'Roll Back…', run: () => void executeAction('git.rollbackPath', { path: tab.path }) },
      ] },
      { id: 'lh', label: 'Local History', submenu: [
        { id: 'lh-show', label: 'Show History', shortcut: 'Alt+Shift+H', run: () => void executeAction('history.show', { path: tab.path }) },
        { id: 'lh-recent', label: 'Recent Changes…', run: () => void executeAction('history.recent') },
      ] },
      { id: 'cleanup', label: 'Cleanup Code…', run: () => void executeAction('cleanup.show', { path: tab.path }) },
      { id: 'hl', label: 'Highlighting Level', submenu: highlightMenuItems(tab.path) },
      { id: 'rename', label: 'Rename…', run: () => EditorService.requestRename(tab.path) },
      menuSeparator('s4'),
      { id: 'reopen', label: 'Reopen Closed Tab', shortcut: 'Ctrl+Shift+T', disabled: !hasClosed, run: () => void EditorService.reopenClosedTab() },
    ];
    showContextMenu(e, items);
  };

  const indexFromEvent = (e: DragEvent): number => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('.kk-tab');
    if (!el) return tabs.length;
    const i = Number(el.dataset.tabIndex);
    const r = el.getBoundingClientRect();
    return e.clientX > r.left + r.width / 2 ? i + 1 : i;
  };

  const onDrop = (e: DragEvent): void => {
    const raw = e.dataTransfer.getData(TAB_DRAG_MIME);
    setDrop(null);
    if (!raw) return;
    e.preventDefault();
    const { groupId: from, path } = JSON.parse(raw) as { groupId: number; path: string };
    groupsActions.moveTab(from, groupId, path, indexFromEvent(e));
    groupsActions.activateTab(groupId, path);
  };

  const openOverflow = (): void => {
    if (!overflowBtn.current) return;
    showMenuBelow(
      overflowBtn.current,
      tabs.map((t) => ({ id: t.path, label: basename(t.path), checked: t.path === active, run: () => groupsActions.activateTab(groupId, t.path) })),
    );
  };

  return (
    <div className="kk-tabbar">
      <div
        ref={scroller}
        className="kk-tabs"
        role="tablist"
        onWheel={(e) => {
          if (scroller.current && Math.abs(e.deltaY) > Math.abs(e.deltaX)) scroller.current.scrollLeft += e.deltaY;
        }}
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes(TAB_DRAG_MIME)) return;
          e.preventDefault();
          setDrop(indexFromEvent(e));
        }}
        onDragLeave={() => setDrop(null)}
        onDrop={onDrop}
      >
        {tabs.map((t, i) => (
          <Tab
            key={t.path}
            groupId={groupId}
            tab={t}
            index={i}
            active={t.path === active}
            hint={hints.get(t.path) ?? null}
            dropBefore={drop === i}
            dropAfter={drop === tabs.length && i === tabs.length - 1}
            onContextMenu={tabMenu}
          />
        ))}
      </div>
      <button ref={overflowBtn} className="kk-tab-overflow" aria-label="All open tabs" data-tooltip="Open tabs" onClick={openOverflow} disabled={tabs.length === 0}>
        <UiIcon name="chevron-down" size={14} />
      </button>
    </div>
  );
}
