import { lazy, Suspense, useState, type ComponentType, type LazyExoticComponent } from 'react';
import { DEFAULT_SIZES, anchorOf, useLayout } from '@/state/layout.store';
import { IconButton } from '@/ui/IconButton';
import { UiIcon } from '@/ui/icons/UiIcon';
import { menuSeparator, showContextMenu, showMenuBelow, type MenuItem } from '@/ui/menuStore';
import { ErrorBoundary } from '@/ui/ErrorBoundary';
import { hideFromSidebar } from './sidebar/sidebarActions';
import { ToolWindowContext } from './ToolWindowContext';
import { IS_NATIVE } from './NativeTitleBar';
import type { ChildWindowHandle } from '@/ui/ChildWindow';
import { useToolWindowRegistry, type Anchor, type ToolWindowDescriptor } from './toolWindows';

const lazyCache = new Map<string, LazyExoticComponent<ComponentType>>();

function lazyBody(d: ToolWindowDescriptor): LazyExoticComponent<ComponentType> {
  let c = lazyCache.get(d.id);
  if (!c) {
    c = lazy(d.component);
    lazyCache.set(d.id, c);
  }
  return c;
}

/** One tool window: docked island, or the whole content of its own native window when `win` is given. */
export function ToolWindowIsland({ d, win }: { d: ToolWindowDescriptor; win?: ChildWindowHandle }) {
  const setFloating = useLayout((s) => s.setFloating);
  const hide = useLayout((s) => s.hideToolWindow);
  const setSize = useLayout((s) => s.setSize);
  const [localView, setLocalView] = useState(d.viewSwitcher?.items[0]?.id);
  const externalView = d.viewSwitcher?.useValue?.();
  const view = externalView ?? localView;
  const setView = (id: string): void => (d.viewSwitcher?.onSelect ? d.viewSwitcher.onSelect(id) : setLocalView(id));
  const Body = lazyBody(d);
  const viewTitle = d.viewSwitcher?.items.find((i) => i.id === view)?.title ?? d.title;

  const options = (): MenuItem[] => [
    ...(d.optionsMenu ? [...d.optionsMenu(), menuSeparator('opt-sep')] : []),
    {
      id: 'viewmode', label: '&View Mode', submenu: [
        { id: 'vm-dock', label: 'Dock Pinned', checked: !win, run: () => { if (win) setFloating(d.id, false); } },
        { id: 'vm-unpinned', label: 'Dock Unpinned', checked: false, disabled: true },
        { id: 'vm-float', label: 'Float', checked: !!win, run: () => { if (!win) setFloating(d.id, true); } },
      ],
    },
    { id: 'resize', label: 'Res&ize', disabled: !!win, submenu: [{ id: 'reset', label: 'Reset Size', run: () => setSize(anchorOf(d.id) ?? d.anchor, DEFAULT_SIZES[anchorOf(d.id) ?? d.anchor]) }] },
    menuSeparator('s1'),
    { id: 'hide', label: 'Hide', icon: 'minus', run: () => hide(d.id) },
    { id: 'hide-sidebar', label: 'Hide from Sidebar', run: () => hideFromSidebar(d.id) },
  ];

  return (
    <section className={win ? 'island tw tw-float' : 'island tw'} aria-label={d.title}>
      <header
        className="tw-header"
        onContextMenu={(e) => showContextMenu(e, options())}
        onMouseDown={win ? (e) => {
          // The header is the title bar of a floating window. Portal-rendered menus bubble here too: ignore them.
          const t = e.target as HTMLElement;
          if (e.button !== 0 || !e.currentTarget.contains(t) || t.closest('button, input, select, textarea, a')) return;
          if (e.detail === 2) win.toggleMaximize();
          else win.startDragging();
        } : undefined}
      >
        {d.viewSwitcher ? (
          <button
            className="tw-title tw-title-btn"
            onClick={(e) =>
              showMenuBelow(
                e.currentTarget,
                (d.viewSwitcher?.items ?? []).map((i) => ({ id: i.id, label: i.title, checked: i.id === view, run: () => setView(i.id) })),
              )
            }
          >
            {viewTitle}
            <UiIcon name="chevron-down" size={14} />
          </button>
        ) : (
          <span className="tw-title">{d.title}</span>
        )}
        {d.headerExtra?.()}
        <span className="tw-spacer" />
        {d.headerActions?.map((a) => <IconButton key={a.id} icon={a.icon} title={a.title} size="sm" onClick={a.run} />)}
        <IconButton icon="more-v" title="Options" size="sm" onClick={(e) => showMenuBelow(e.currentTarget, options())} />
        {win ? (
          <>
            <IconButton icon="arrow-down" title="Dock to Main Window" size="sm" onClick={() => setFloating(d.id, false)} />
            {IS_NATIVE && <button className="icon-btn-win" aria-label={win.maximized ? 'Restore' : 'Maximize'} onClick={win.toggleMaximize}><UiIcon name={win.maximized ? 'restore' : 'maximize'} size={14} strokeWidth={1.4} /></button>}
            <IconButton icon="close" title="Close" size="sm" onClick={() => hide(d.id)} />
          </>
        ) : (
          <IconButton icon="minus" title="Hide" size="sm" onClick={() => hide(d.id)} />
        )}
      </header>
      <div className="tw-body">
        <ToolWindowContext.Provider value={d}>
          <Suspense fallback={null}>
            <ErrorBoundary label={`${d.title} window`} compact>
              <Body />
            </ErrorBoundary>
          </Suspense>
        </ToolWindowContext.Provider>
      </div>
    </section>
  );
}

/** Renders the visible tool window of an anchor. Hidden tool windows are never mounted. */
export function ToolWindowHost({ anchor }: { anchor: Anchor }) {
  const activeId = useLayout((s) => s.active[anchor]);
  const d = useToolWindowRegistry((s) => s.items.find((x) => x.id === activeId));
  if (!d) return null;
  return <ToolWindowIsland key={d.id} d={d} />;
}
