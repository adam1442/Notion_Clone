import { createElement, lazy, Suspense } from 'react';
import { platformReady } from '@/app/services';
import { registerAction } from '@/actions/registry';
import { setEditorIslandComponent } from '@/shell/editorSlot';
import { statusBarWidgets } from '@/shell/statusBarWidgets';
import { setEditorSetting, getEditorSettings } from './editorSettings';
import { LIVE_TEMPLATES_STORE_KEY, setUserLiveTemplates, type LiveTemplate } from './languages/snippets';
import { startExternalWatch } from './service/externalChanges';
import { EditorService } from './service/EditorService';
import { groupsActions, useGroups } from './service/groupsStore';
import { installAutosave } from './service/saveService';
import { restoreSession, startSessionPersistence } from './service/session';
import { openGoToLine } from './service/uiState';
import { CaretWidget, EncodingWidget, EolWidget, IndentWidget, LanguageWidget, PersianWidget, ReadOnlyWidget } from './ui/statusWidgets';

/**
 * Editor feature entry (agent 2). Everything heavy (Monaco, groups UI) is lazy: the shell paints first and the
 * editor island shows a skeleton until `EditorArea` has been fetched.
 */
const EditorArea = lazy(() => import('./ui/EditorArea'));

function EditorIsland() {
  const skeleton = createElement('div', { className: 'kk-skeleton', 'aria-busy': true }, ...[60, 80, 45, 70, 55].map((w, i) => createElement('i', { key: i, style: { width: `${w}%` } })));
  return createElement(Suspense, { fallback: skeleton }, createElement(EditorArea));
}
setEditorIslandComponent(EditorIsland);

statusBarWidgets.register({ id: 'persian', title: 'Persian Text Indicator', align: 'right', priority: 25, component: PersianWidget });
statusBarWidgets.register({ id: 'caret', title: 'Caret Position', align: 'right', priority: 20, component: CaretWidget });
statusBarWidgets.register({ id: 'eol', title: 'Line Separator', align: 'right', priority: 30, component: EolWidget });
statusBarWidgets.register({ id: 'encoding', title: 'Encoding', align: 'right', priority: 40, component: EncodingWidget });
statusBarWidgets.register({ id: 'language', title: 'Language', align: 'right', priority: 45, component: LanguageWidget });
statusBarWidgets.register({ id: 'indent', title: 'Indentation', align: 'right', priority: 50, component: IndentWidget });
statusBarWidgets.register({ id: 'readonly', title: 'Read-only Lock', align: 'right', priority: 55, component: ReadOnlyWidget });

const focusedGroup = (): number => useGroups.getState().focused;
const activeTab = (): string | null => EditorService.activePath;
const cycle = (delta: number): void => {
  const g = useGroups.getState().groups[focusedGroup()];
  if (!g || g.tabs.length < 2) return;
  const i = g.tabs.findIndex((t) => t.path === g.active);
  groupsActions.activateTab(g.id, g.tabs[(i + delta + g.tabs.length) % g.tabs.length].path);
};

registerAction({ id: 'editor.save', title: 'Save', category: 'Editor', defaultKeys: ['Ctrl+S'], run: () => void EditorService.saveActive() });
registerAction({ id: 'editor.saveAll', title: 'Save All', category: 'Editor', defaultKeys: ['Ctrl+Shift+S'], run: () => void EditorService.saveAll() });
registerAction({ id: 'editor.closeTab', title: 'Close Tab', category: 'Editor', defaultKeys: ['Ctrl+F4'], run: () => { const p = activeTab(); if (p) void EditorService.closeTab(p, focusedGroup()); } });
registerAction({ id: 'editor.reopenClosedTab', title: 'Reopen Closed Tab', category: 'Editor', defaultKeys: ['Ctrl+Shift+T'], run: () => void EditorService.reopenClosedTab() });
registerAction({ id: 'editor.splitRight', title: 'Split Right', category: 'Editor', run: () => EditorService.split(focusedGroup(), 'row') });
registerAction({ id: 'editor.splitDown', title: 'Split Down', category: 'Editor', run: () => EditorService.split(focusedGroup(), 'column') });
registerAction({ id: 'editor.goToLine', title: 'Go to Line/Column…', category: 'Editor', defaultKeys: ['Ctrl+G'], run: openGoToLine });
registerAction({ id: 'editor.pinTab', title: 'Pin/Unpin Tab', category: 'Editor', run: () => { const p = activeTab(); const g = useGroups.getState().groups[focusedGroup()]; const t = g?.tabs.find((x) => x.path === p); if (t) groupsActions.setPinned(g.id, t.path, !t.pinned); } });
registerAction({ id: 'editor.nextTab', title: 'Next Tab', category: 'Editor', defaultKeys: ['Alt+ArrowRight'], run: () => cycle(1) });
registerAction({ id: 'editor.previousTab', title: 'Previous Tab', category: 'Editor', defaultKeys: ['Alt+ArrowLeft'], run: () => cycle(-1) });
registerAction({ id: 'editor.toggleBreadcrumbs', title: 'Toggle Breadcrumbs', category: 'Editor', run: () => setEditorSetting('showBreadcrumbs', !getEditorSettings().showBreadcrumbs) });
registerAction({ id: 'editor.toggleZwnj', title: 'Toggle ZWNJ/RLM/LRM Markers', category: 'Editor', run: () => setEditorSetting('showZwnj', !getEditorSettings().showZwnj) });

// Background services start after the platform + demo workspace + persisted settings are ready (never blocks first paint).
void (async () => {
  const [{ bootstrapAsync }, platform] = await Promise.all([import('@/app/bootstrap'), platformReady]);
  await bootstrapAsync();
  const saved = await platform.store.get<LiveTemplate[]>(LIVE_TEMPLATES_STORE_KEY);
  if (Array.isArray(saved)) setUserLiveTemplates(saved);
  installAutosave();
  startExternalWatch();
  await restoreSession();
  startSessionPersistence();
})();

import { registerSettings } from '@/features/settings/registry';
import { adaptLegacy } from '@/features/settings/adapters';
import { EDITOR_SETTING_DEFS } from './editorSettings';
registerSettings(adaptLegacy(EDITOR_SETTING_DEFS));
