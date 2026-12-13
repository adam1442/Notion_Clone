import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import * as T from '@/core/tabs/tabs';
import { useFeature } from '@/store/featuresStore';
import { useTabsStore } from '@/store/tabsStore';
import { useRecentStore } from '@/store/recentStore';
import { useWorkflowStore } from '@/store/workflowStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { useWritingStore } from '@/store/writingStore';
import { isApplePlatform } from '@/ui/platform';
import { useTabActions } from './useTabActions';

const isEditable = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && (target.isContentEditable || target.matches('input, textarea, select'));

/**
 * Renders nothing. (1) mirrors router navigation into the active tab's history and restores the tabs after a
 * reload; (2) owns the workflow shortcuts. Why two key sets: browsers reserve Ctrl+T/W/Tab/N for themselves and
 * never deliver them to the page, so they only work in the installed PWA / desktop shell. Every such shortcut
 * therefore has an Alt-based twin that works in a normal tab (listed in the Shortcuts dialog).
 */
export function TabsController() {
  const tabsOn = useFeature('tabs');
  const agendaOn = useFeature('agenda');
  const writingOn = useFeature('writing');
  const status = useWorkspaceStore((s) => s.status);
  const location = useLocation();
  const navigate = useNavigate();
  const actions = useTabActions();
  const restored = useRef(false);

  useEffect(() => {
    if (!tabsOn || status !== 'ready') return;
    const { update } = useTabsStore.getState();
    if (!restored.current) {
      restored.current = true;
      const pages = useWorkspaceStore.getState().pages;
      update((s) =>
        T.pruneMissing(s, (path) => {
          const id = T.pageIdOfPath(path);
          return id === null || pages[id] !== undefined;
        }),
      );
      const target = T.currentPath(T.activeTab(useTabsStore.getState().state));
      if (location.pathname === '/' && target !== '/') {
        navigate(target, { replace: true });
        return;
      }
    }
    update((s) => T.visit(s, location.pathname));
  }, [tabsOn, status, location.pathname, navigate]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented) return;
      const { code, altKey, shiftKey } = event;
      const mod = event.ctrlKey || event.metaKey;
      const handled = (): void => {
        event.preventDefault();
        event.stopImmediatePropagation();
      };
      const plainAlt = !mod && altKey && !shiftKey;

      if (tabsOn) {
        const active = T.activeTab(useTabsStore.getState().state);
        if ((mod && !altKey && !shiftKey && code === 'KeyT') || (plainAlt && code === 'KeyN')) {
          handled();
          actions.newTab();
        } else if ((mod && !altKey && !shiftKey && code === 'KeyW') || (plainAlt && code === 'KeyW')) {
          handled();
          actions.close(active.id);
        } else if (event.ctrlKey && !altKey && code === 'Tab') {
          handled();
          actions.cycle(shiftKey ? -1 : 1);
        } else if (plainAlt && (code === 'BracketRight' || code === 'BracketLeft')) {
          handled();
          actions.cycle(code === 'BracketRight' ? 1 : -1);
        } else if (
          // Alt+Arrow is a word jump in macOS text fields, so there only the Cmd+[ / ] pair is taken.
          plainAlt &&
          (code === 'ArrowLeft' || code === 'ArrowRight') &&
          !(isApplePlatform() && isEditable(event.target))
        ) {
          handled();
          if (code === 'ArrowLeft') actions.back();
          else actions.forward();
        } else if (mod && !altKey && !shiftKey && (code === 'BracketLeft' || code === 'BracketRight')) {
          handled();
          if (code === 'BracketLeft') actions.back();
          else actions.forward();
        } else if (mod && shiftKey && !altKey && code === 'Backslash') {
          handled();
          if (active.split) actions.closeSplit();
          else {
            // Prefer the most recent OTHER page so the two panes do not edit the same document.
            const here = T.pageIdOfPath(T.currentPath(active));
            const other = useRecentStore.getState().ids.find((id) => id !== here);
            actions.openSplit(other ? `/p/${other}` : T.currentPath(active));
          }
        } else if (code === 'F6' && !mod && !altKey && active.split) {
          handled();
          actions.focusPane(active.split.focus === 'primary' ? 'secondary' : 'primary');
        } else if (mod && shiftKey && !altKey && code === 'KeyO') {
          handled();
          const flow = useWorkflowStore.getState();
          if (!flow.switcherOpen) flow.openSwitcher(true);
        }
      }
      if (
        agendaOn &&
        code === 'KeyN' &&
        shiftKey &&
        ((mod && !altKey) || (!mod && altKey))
      ) {
        handled();
        useWorkflowStore.getState().setCaptureOpen(true);
      }
      if (writingOn && !mod && altKey && shiftKey) {
        const writing = useWritingStore.getState();
        if (code === 'KeyT') {
          handled();
          writing.patch({ typewriter: !writing.typewriter });
        } else if (code === 'KeyD') {
          handled();
          writing.patch({ dim: !writing.dim });
        } else if (code === 'KeyG') {
          handled();
          writing.patch({ goalOn: !writing.goalOn });
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [tabsOn, agendaOn, writingOn, actions]);

  // Ctrl/Cmd/middle-click on a link to a page opens it in a background tab instead of navigating.
  useEffect(() => {
    if (!tabsOn) return undefined;
    const onClick = (event: MouseEvent): void => {
      const wantsTab =
        (event.type === 'click' && (event.ctrlKey || event.metaKey) && event.button === 0) ||
        (event.type === 'auxclick' && event.button === 1);
      if (!wantsTab || !(event.target instanceof Element)) return;
      const el = event.target.closest<HTMLElement>('[data-tab-path], a[href^="#/p/"]');
      const path = el?.dataset['tabPath'] ?? el?.getAttribute('href')?.replace(/^#/, '');
      if (!path) return;
      event.preventDefault();
      event.stopPropagation();
      actions.openInBackground(path);
    };
    document.addEventListener('click', onClick, true);
    document.addEventListener('auxclick', onClick, true);
    return () => {
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('auxclick', onClick, true);
    };
  }, [tabsOn, actions]);

  return null;
}
