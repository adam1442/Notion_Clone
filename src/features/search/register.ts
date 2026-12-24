import { openSettings } from '@/features/settings/dialogStore';
import { contributeMenu, setFolderOrder } from '@/actions/menuModel';
import { executeAction, getAction, registerAction } from '@/actions/registry';
import { getKeybindingLabel, useKeymap, SCHEME_TITLES } from '@/actions/keymap/keymap';
import { KEYMAP_SCHEMES } from '@/actions/types';
import { contextKeys } from '@/actions/contextKeys';
import { platform } from '@/app/services';
import { EditorService } from '@/features/editor/service/EditorService';
import { getEditorSettings } from '@/features/editor/editorSettings';
import { useGroups } from '@/features/editor/service/groupsStore';
import { toolWindows } from '@/shell/toolWindows';
import { DEFAULT_SIZES, useLayout } from '@/state/layout.store';
import { getShownNow } from '@/shell/sidebar/sidebarState';
import { openSidebarSettings } from '@/shell/sidebar/sidebarActions';
import { notify } from '@/state/notifications.store';
import { useSettings } from '@/state/settings.store';
import { useRecentWorkspaces } from '@/state/recentWorkspaces.store';
import { useWorkspace } from '@/state/workspace.store';
import { menuSeparator, type MenuItem } from '@/ui/menuStore';
import { registerEditorCommands } from './editorCommands';
import { nav } from './navHistory';
import { openPopup, usePopup } from './popupStore';
import { showFileStructure, showGenerate, showRecentFiles, showRecentLocations, showRefactorThis, runRefactorMatching } from './navPopups';
import { armSwitcher, cycleSwitcher } from './Switcher';
import { findUsages } from './panels/usagesStore';
import { useFind } from './find/findStore';

toolWindows.register({ id: 'find', category: 'Code', defaultVisible: true, description: 'Search results (Find in Files).', title: 'Find', icon: 'search', anchor: 'bottom', stripeGroup: 'bottom', defaultSize: 280, shortcutIndex: 3, component: () => import('./find/FindToolWindow') });
toolWindows.register({ id: 'usages', category: 'Code', defaultVisible: false, description: 'Find Usages results.', title: 'Usages', icon: 'locate', anchor: 'bottom', stripeGroup: 'bottom', defaultSize: 280, component: () => import('./panels/UsagesPanel') });
toolWindows.register({ id: 'todo', category: 'Code', defaultVisible: false, description: 'TODO / FIXME comments in the solution.', title: 'TODO', icon: 'todo', anchor: 'bottom', stripeGroup: 'bottom', defaultSize: 240, component: () => import('./panels/TodoPanel') });
toolWindows.register({ id: 'structure', category: 'Code', defaultVisible: true, description: 'Members of the current file.', title: 'Structure', icon: 'structure', anchor: 'right', stripeGroup: 'top', defaultSize: 320, shortcutIndex: 7, component: () => import('./panels/StructurePanel') });

const A = registerAction;
const seedText = (): string | undefined => {
  const ed = EditorService.activeEditor;
  const sel = ed?.getSelection();
  const t = sel && !sel.isEmpty() ? ed?.getModel()?.getValueInRange(sel) : undefined;
  return t && !t.includes('\n') ? t : undefined;
};

export function registerSearchActions(): void {
  registerEditorCommands();
  A({ id: 'search.everywhere', title: 'Search Everywhere', category: 'Navigate', icon: 'search', aliases: ['double shift', 'go to anything'], run: () => openPopup({ kind: 'se', tab: 'all', initial: seedText() }) });
  A({ id: 'search.findAction', title: 'Find Action…', category: 'Navigate', aliases: ['command palette'], run: () => openPopup({ kind: 'se', tab: 'actions' }) });
  A({ id: 'nav.gotoFile', title: 'Go to File…', category: 'Navigate', run: () => openPopup({ kind: 'se', tab: 'files', initial: seedText() }) });
  A({ id: 'nav.gotoClass', title: 'Go to Type…', category: 'Navigate', aliases: ['class'], run: () => openPopup({ kind: 'se', tab: 'classes', initial: seedText() }) });
  A({ id: 'nav.gotoSymbol', title: 'Go to Symbol…', category: 'Navigate', run: () => openPopup({ kind: 'se', tab: 'symbols', initial: seedText() }) });
  A({ id: 'nav.recentFiles', title: 'Recent Files', category: 'Navigate', run: showRecentFiles });
  A({ id: 'nav.recentLocations', title: 'Recent Locations', category: 'Navigate', run: showRecentLocations });
  A({ id: 'nav.back', title: 'Back', category: 'Navigate', icon: 'back', enabled: () => nav.canBack(), run: () => void nav.back() });
  A({ id: 'nav.forward', title: 'Forward', category: 'Navigate', icon: 'forward', enabled: () => nav.canForward(), run: () => void nav.forward() });
  A({ id: 'nav.lastEditLocation', title: 'Last Edit Location', category: 'Navigate', run: () => void nav.lastEdit() });
  A({ id: 'nav.fileStructure', title: 'File Structure', category: 'Navigate', run: showFileStructure });
  const sw = (reverse: boolean) => (): void => {
    if (usePopup.getState().current?.kind === 'switcher') cycleSwitcher(reverse ? -1 : 1, EditorService.getMruList().length);
    else { armSwitcher(); openPopup({ kind: 'switcher', reverse }); }
  };
  A({ id: 'nav.switcher', title: 'Switcher', category: 'Navigate', run: sw(false) });
  A({ id: 'nav.switcherBack', title: 'Switcher (Backwards)', category: 'Navigate', run: sw(true) });
  A({ id: 'search.findInFiles', title: 'Find in Files…', category: 'Edit', icon: 'search', run: () => openPopup({ kind: 'find', replace: false, initial: seedText() }) });
  A({ id: 'search.replaceInFiles', title: 'Replace in Files…', category: 'Edit', run: () => openPopup({ kind: 'find', replace: true, initial: seedText() }) });
  A({ id: 'search.openFindWindow', title: 'Find Window', category: 'View', run: () => useLayout.getState().toggleToolWindow('find') });
  A({
    id: 'usages.find', title: 'Find Usages', category: 'Navigate', when: 'editorFocus',
    run: () => {
      const ed = EditorService.activeEditor;
      const path = EditorService.activePath;
      const pos = ed?.getPosition();
      const word = pos ? ed?.getModel()?.getWordAtPosition(pos) : null;
      if (!ed || !path || !pos || !word) return void notify({ kind: 'info', title: 'Find Usages', message: 'Place the caret on a symbol.', timeoutMs: 2500 });
      void findUsages({ path, line: pos.lineNumber, column: word.startColumn, name: word.word });
    },
  });
  A({ id: 'tools.todo', title: 'TODO', category: 'View', run: () => useLayout.getState().toggleToolWindow('todo') });
  A({ id: 'refactor.this', title: 'Refactor This…', category: 'Refactor', when: 'editorFocus', run: showRefactorThis });
  A({ id: 'code.generate', title: 'Generate…', category: 'Code', when: 'editorFocus', run: showGenerate });
  const R = (id: string, title: string, re: RegExp): void => void A({ id, title, category: 'Refactor', when: 'editorFocus', enabled: () => contextKeys.get('languageServerReady') === true, run: () => void runRefactorMatching(re, title) });
  R('refactor.extractMethod', 'Extract Method…', /extract.*method|extract.*function/i);
  R('refactor.introduceVariable', 'Introduce Variable…', /introduce.*(variable|local)|extract.*(variable|local)/i);
  R('refactor.inline', 'Inline…', /inline/i);
  R('refactor.moveType', 'Move Type to File…', /move.*(type|class).*file|move type/i);

  // ── view / window / app ──
  const fontSize = (): number => getEditorSettings().fontSize;
  A({ id: 'view.zoomIn', title: 'Zoom In', category: 'View', run: () => useSettings.getState().setValue('editor.fontSize', Math.min(40, fontSize() + 1)) });
  A({ id: 'view.zoomOut', title: 'Zoom Out', category: 'View', run: () => useSettings.getState().setValue('editor.fontSize', Math.max(8, fontSize() - 1)) });
  A({ id: 'view.zoomReset', title: 'Reset Zoom', category: 'View', run: () => useSettings.getState().resetValue('editor.fontSize') });
  let beforeDf: ReturnType<typeof useLayout.getState>['active'] | null = null;
  A({ id: 'view.distractionFree', title: 'Distraction Free Mode', category: 'View', checked: () => beforeDf !== null, run: () => {
    if (beforeDf) { useLayout.setState({ active: beforeDf }); beforeDf = null; } else { beforeDf = useLayout.getState().active; useLayout.getState().hideAll(); }
  } });
  A({ id: 'view.fullScreen', title: 'Full Screen', category: 'View', checked: () => !!document.fullscreenElement, run: () => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()) });
  A({ id: 'view.mainMenuToolbar', title: 'Show Main Menu in Separate Toolbar', category: 'View', checked: () => useSettings.getState().values['ui.mainMenuSeparateToolbar'] === true, run: () => useSettings.getState().setValue('ui.mainMenuSeparateToolbar', useSettings.getState().values['ui.mainMenuSeparateToolbar'] !== true) });
  A({ id: 'window.closeAllTabs', title: 'Close All Tabs', category: 'Window', run: () => void EditorService.closeTabs(Object.values(useGroups.getState().groups).flatMap((g) => g.tabs.map((t) => ({ path: t.path, groupId: g.id })))) });
  A({ id: 'window.resetLayout', title: 'Reset Layout', category: 'Window', run: () => useLayout.setState({ sizes: { ...DEFAULT_SIZES }, active: { left: 'explorer', right: null, bottom: null } }) });
  A({ id: 'file.newSolution', title: 'New Solution…', category: 'File', run: () => {
    const id = ['project.newSolution', 'project.new', 'dotnet.newProject', 'project.newProject'].find((x) => getAction(x));
    if (id) void executeAction(id, undefined, 'menu');
    else notify({ kind: 'info', title: 'New Solution', message: 'The New Project wizard is provided by the Welcome/Settings agent.', timeoutMs: 3500 });
  } });
  A({ id: 'app.settings', title: 'Settings…', category: 'File', icon: 'settings', run: () => {
    const id = ['settings.open', 'app.openSettings'].find((x) => getAction(x));
    if (id) void executeAction(id); else notify({ kind: 'info', title: 'Settings', message: 'The Settings dialog is provided by agent 8.', timeoutMs: 3000 });
  } });
  A({ id: 'app.keyboardShortcuts', title: 'Keyboard Shortcuts', category: 'Help', run: () => openSettings('keymap') });
  A({ id: 'app.about', title: 'About Kekenik Code', category: 'Help', run: () => void notify({ kind: 'info', title: 'Kekenik Code', message: 'A Rider-style C#/.NET editor. Web preview build.', timeoutMs: 5000 }) });
  A({ id: 'app.exit', title: 'Exit', category: 'File', run: () => void platform().window.close() });
  for (const s of KEYMAP_SCHEMES) A({ id: `keymap.scheme.${s}`, title: `Keymap: ${SCHEMES_LABEL[s]}`, category: 'Keymap', checked: () => useKeymap.getState().scheme === s, run: () => useKeymap.getState().setScheme(s) });
  A({ id: 'search.clearResults', title: 'Clear Find Results', category: 'Edit', run: () => useFind.getState().clear() });

  registerMenus();
}
const SCHEMES_LABEL = SCHEME_TITLES;

function openRecent(): MenuItem[] {
  const items = useRecentWorkspaces.getState().items.slice(0, 12);
  if (!items.length) return [{ id: 'recent-none', label: 'No Recent Projects', disabled: true }];
  return [...items.map((r): MenuItem => ({ id: r.path, label: `${r.pinned ? '📌 ' : ''}${r.name}`, shortcut: undefined, symbol: r.kind === 'folder' ? 'folder' : 'sln', run: () => void useWorkspace.getState().openWorkspace(r.path) })), menuSeparator('recent-sep'), { id: 'recent-clear', label: 'Clear Recent Projects', run: () => useRecentWorkspaces.getState().clear() }];
}

/** View ▸ Tool Windows: EVERY window (hidden ones included); the check means “icon is shown in the sidebar”. */
function toolWindowItems(): MenuItem[] {
  const shown = getShownNow();
  return [
    ...toolWindows.list().map((d): MenuItem => ({ id: d.id, label: d.title, icon: d.icon, shortcut: getKeybindingLabel(`toolWindow.toggle.${d.id}`), checked: shown.has(d.id), run: () => useLayout.getState().toggleToolWindow(d.id) })),
    menuSeparator('tw-sep'),
    { id: 'tw-customize', label: 'Customize Sidebar…', run: openSidebarSettings },
  ];
}

function registerMenus(): void {
  const act = (path: string[], items: Array<[string, number, string?]>): void => { contributeMenu(items.map(([actionId, order, group]) => ({ path, actionId, order, group }))); };
  act(['File'], [['file.newSolution', 10, 'new'], ['workspace.open', 20, 'open'], ['workspace.openFolder', 25, 'open'], ['workspace.close', 40, 'close'], ['editor.saveAll', 50, 'save'], ['editor.save', 55, 'save'], ['app.settings', 60, 'settings'], ['app.exit', 90, 'exit']]);
  contributeMenu({ path: ['File'], order: 30, group: 'open', label: 'Open Recent', build: openRecent });
  act(['Edit'], [['edit.undo', 10, 'undo'], ['edit.redo', 11, 'undo'], ['edit.cut', 20, 'clip'], ['edit.copy', 21, 'clip'], ['edit.paste', 22, 'clip'], ['edit.selectAll', 23, 'clip'], ['edit.find', 30, 'find'], ['edit.replace', 31, 'find'], ['search.findInFiles', 32, 'find'], ['search.replaceInFiles', 33, 'find'], ['kk.findPersianVariants', 34, 'find'], ['kk.normalizeArabic', 40, 'fa']]);
  contributeMenu({ path: ['View'], order: 10, group: 'tw', label: 'Tool Windows', build: toolWindowItems });
  act(['View'], [['view.hideAllToolWindows', 20, 'tw'], ['search.openFindWindow', 30, 'wins'], ['tools.todo', 31, 'wins'], ['problems.open', 32, 'wins'], ['editor.toggleBreadcrumbs', 40, 'ed'], ['view.mainMenuToolbar', 50, 'ui']]);
  act(['View', 'Appearance'], [['view.toggleTheme', 10, 'theme'], ['view.zoomIn', 20, 'zoom'], ['view.zoomOut', 21, 'zoom'], ['view.zoomReset', 22, 'zoom'], ['view.distractionFree', 30, 'mode'], ['view.fullScreen', 31, 'mode']]);
  setFolderOrder(['View', 'Appearance'], 15);
  act(['Navigate'], [['search.everywhere', 10, 'se'], ['search.findAction', 11, 'se'], ['nav.gotoFile', 20, 'goto'], ['nav.gotoClass', 21, 'goto'], ['nav.gotoSymbol', 22, 'goto'], ['editor.goToLine', 23, 'goto'], ['nav.gotoDeclaration', 30, 'decl'], ['nav.gotoImplementation', 31, 'decl'], ['nav.gotoTypeDeclaration', 32, 'decl'], ['usages.find', 33, 'decl'], ['nav.fileStructure', 34, 'decl'], ['nav.back', 40, 'hist'], ['nav.forward', 41, 'hist'], ['nav.lastEditLocation', 42, 'hist'], ['nav.recentFiles', 43, 'hist'], ['nav.recentLocations', 44, 'hist'], ['build.nextError', 50, 'err'], ['build.prevError', 51, 'err'], ['explorer.locate', 52, 'err']]);
  act(['Code'], [['code.contextActions', 10, 'ctx'], ['code.generate', 11, 'ctx'], ['code.reformat', 20, 'fmt'], ['lsp.organizeImports', 21, 'fmt'], ['edit.comment', 30, 'cm'], ['edit.commentBlock', 31, 'cm'], ['edit.duplicateLine', 40, 'ln'], ['edit.deleteLine', 41, 'ln'], ['edit.moveLineUp', 42, 'ln'], ['edit.moveLineDown', 43, 'ln'], ['edit.extendSelection', 50, 'sel'], ['edit.shrinkSelection', 51, 'sel']]);
  act(['Refactor'], [['refactor.this', 10, 'this'], ['code.rename', 20, 'ops'], ['refactor.extractMethod', 21, 'ops'], ['refactor.introduceVariable', 22, 'ops'], ['refactor.inline', 23, 'ops'], ['refactor.moveType', 24, 'ops']]);
  act(['Build'], [['build.solution', 10, 'sln'], ['build.rebuildSolution', 11, 'sln'], ['build.cleanSolution', 12, 'sln'], ['build.project', 20, 'prj'], ['build.rebuildProject', 21, 'prj'], ['build.cleanProject', 22, 'prj'], ['build.stop', 30, 'stop'], ['nuget.restore', 40, 'nuget']]);
  act(['Run'], [['run.run', 10, 'run'], ['debug.project', 11, 'run'], ['run.rerun', 12, 'run'], ['run.stop', 20, 'stop'], ['run.stopAll', 21, 'stop'], ['run.editConfigurations', 30, 'cfg'], ['tests.runAll', 40, 'test']]);
  act(['Tools'], [['terminal.toggle', 10, 'term'], ['terminal.new', 11, 'term'], ['nuget.open', 20, 'nuget'], ['services.open', 30, 'svc'], ['lsp.restart', 40, 'lsp'], ['lsp.showLog', 41, 'lsp']]);
  act(['Git'], [['git.commitWindow', 10, 'c'], ['git.update', 11, 'c'], ['git.push', 12, 'c'], ['git.fetch', 13, 'c'], ['git.branches', 20, 'b'], ['git.newBranch', 21, 'b'], ['git.annotate', 30, 'x'], ['git.resolveConflicts', 31, 'x'], ['diff.compareWith', 32, 'x'], ['git.compareClipboard', 33, 'x'], ['git.createPatch', 34, 'x'], ['git.copyPatch', 35, 'x'], ['git.init', 40, 'i'], ['git.clone', 41, 'i']]);
  act(['Window'], [['editor.splitRight', 10, 'split'], ['editor.splitDown', 11, 'split'], ['editor.nextTab', 20, 'tabs'], ['editor.previousTab', 21, 'tabs'], ['editor.closeTab', 22, 'tabs'], ['window.closeAllTabs', 23, 'tabs'], ['editor.reopenClosedTab', 24, 'tabs'], ['window.resetLayout', 30, 'layout']]);
  act(['Help'], [['app.keyboardShortcuts', 10, 'k'], ['app.about', 90, 'about']]);
  act(['Help', 'Keymap Scheme'], KEYMAP_SCHEMES.map((s, i): [string, number] => [`keymap.scheme.${s}`, 10 + i]));
}

import { statusBarWidgets } from '@/shell/statusBarWidgets';
import { ChordStatus } from '@/actions/ChordStatus';
statusBarWidgets.register({ id: 'kk.chord', title: 'Keymap chord', align: 'left', priority: 1, component: ChordStatus });

import { registerSettings } from '@/features/settings/registry';
import { adaptLegacy } from '@/features/settings/adapters';
import { SEARCH_SETTING_DEFS } from './settings';
registerSettings(adaptLegacy(SEARCH_SETTING_DEFS));
