import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import * as T from '@/core/tabs/tabs';
import { translate } from '@/i18n';
import { useSettingsStore } from '@/store/settingsStore';
import { useTabsStore } from '@/store/tabsStore';
import { useUiStore } from '@/store/uiStore';
import { useWorkspaceStore } from '@/store/workspaceStore';

/** Title of a path for tabs and announcements ("Home", "My Day" or the page title). */
export function titleOfPath(path: string): string {
  const language = useSettingsStore.getState().language;
  const id = T.pageIdOfPath(path);
  if (id) {
    const page = useWorkspaceStore.getState().pages[id];
    if (!page) return translate(language, 'notFound.title');
    return page.title.trim() ? page.title : translate(language, 'page.untitled');
  }
  return path === '/my-day' ? translate(language, 'agenda.title') : translate(language, 'tabs.home');
}

/**
 * Every tab operation. The model changes first; the router follows when the active entry changed, so the URL
 * always matches the active tab (the router stays the source of truth for rendering).
 */
export function useTabActions() {
  const navigate = useNavigate();
  return useMemo(() => {
    const commit = (change: (s: T.TabsState) => T.TabsState): void => {
      const { state, update } = useTabsStore.getState();
      const before = T.activeTab(state);
      update(change);
      const after = T.activeTab(useTabsStore.getState().state);
      if (after.id !== before.id || T.currentPath(after) !== T.currentPath(before)) {
        navigate(T.currentPath(after));
      }
    };
    return {
      newTab: (): void => {
        commit((s) => T.openTab(s, '/'));
        useUiStore.getState().setSearchOpen(true);
      },
      /** Browser-style background tab: opened next to the current one without leaving it. */
      openInBackground: (path: string): void => {
        useTabsStore.getState().update((s) => T.openTab(s, path, { activate: false }));
        const language = useSettingsStore.getState().language;
        useUiStore.getState().announce(translate(language, 'tabs.newOpened', { title: titleOfPath(path) }));
      },
      close: (id: string): void => commit((s) => T.closeTab(s, id)),
      closeOthers: (id: string): void => commit((s) => T.closeOthers(s, id)),
      activate: (id: string): void => commit((s) => T.activate(s, id)),
      back: (): void => commit(T.back),
      forward: (): void => commit(T.forward),
      cycle: (direction: 1 | -1): void => commit((s) => T.cycle(s, direction)),
      pin: (id: string, pinned: boolean): void => commit((s) => T.setPinned(s, id, pinned)),
      move: (from: number, to: number): void => commit((s) => T.moveTab(s, from, to)),
      openSplit: (path: string): void => commit((s) => T.setSplit(s, s.activeId, path)),
      closeSplit: (): void => commit((s) => T.setSplit(s, s.activeId, null)),
      focusPane: (focus: T.PaneFocus): void => commit((s) => T.setSplitFocus(s, s.activeId, focus)),
      /** Moves the split pane's page into the main pane and closes the split. */
      splitToMain: (): void => {
        const tab = T.activeTab(useTabsStore.getState().state);
        const path = tab.split?.path;
        if (!path) return;
        commit((s) => T.visit(T.setSplit(s, s.activeId, null), path));
        navigate(path);
      },
    };
  }, [navigate]);
}
