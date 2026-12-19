import { registerAction } from '@/actions/registry';
import { EditorService } from '@/features/editor/service/EditorService';
import { getSetting, setSetting } from '@/features/settings/api';
import { registerSettings, registerSettingsPage } from '@/features/settings/registry';
import { statusBarWidgets } from '@/shell/statusBarWidgets';
import { toolWindows } from '@/shell/toolWindows';
import { useLayout } from '@/state/layout.store';
import { TestsStatusWidget } from './StatusWidget';
import { TESTS_DEFS } from './settings';

/**
 * Test Explorer (agent 21). This file is imported at startup, so it only registers metadata: everything else
 * (discovery, runner, panel, editor integration) is loaded on first use via dynamic imports.
 */
const C = (): Promise<typeof import('./commands').TestCommands> => import('./commands').then((m) => m.TestCommands);
const show = (): void => useLayout.getState().showToolWindow('tests');

registerSettings(TESTS_DEFS);
registerSettingsPage({ path: ['Build, Execution, Deployment', 'Unit Testing'], title: 'Unit Testing', keywords: ['tests', 'xunit', 'nunit', 'mstest', 'trx', 'runsettings', 'continuous testing', 'debug test'] });

toolWindows.register({ id: 'tests', category: 'Run & Debug', defaultVisible: false, description: 'Discover and run unit tests.', title: 'Unit Tests', icon: 'flask', anchor: 'bottom', stripeGroup: 'bottom', defaultSize: 300, component: () => import('./TestsPanel') });
statusBarWidgets.register({ id: 'tests', title: 'Unit Tests', align: 'left', priority: 40, component: TestsStatusWidget });

const MENU = (order: number) => ({ path: ['Run'], order: 70 + order, group: 'tests' });

registerAction({ id: 'tests.open', title: 'Unit Tests', category: 'Tool Windows', icon: 'flask', aliases: ['test explorer', 'xunit', 'nunit', 'mstest'], run: show });
registerAction({
  id: 'tests.runAll', title: 'Run All Tests', category: 'Test', icon: 'run', defaultKeys: ['Ctrl+U Ctrl+L'], keys: { vscode: ['Ctrl+; A'] }, menu: MENU(0),
  run: async () => void (await C()).runAll(false),
});
registerAction({
  id: 'tests.debugAll', title: 'Debug All Tests', category: 'Test', icon: 'bug', menu: MENU(1),
  run: async () => void (await C()).runAll(true),
});
registerAction({
  id: 'tests.runAtCaret', title: 'Run Unit Tests Here', category: 'Test', aliases: ['run test at cursor', 'run test in context'], keys: { rider: ['Ctrl+U R'], vs: ['Ctrl+R T'], vscode: ['Ctrl+; C'] }, menu: MENU(2),
  run: async () => void (await C()).runAtCaret(false),
});
registerAction({
  id: 'tests.debugAtCaret', title: 'Debug Unit Tests Here', category: 'Test', aliases: ['debug test at cursor'], keys: { rider: ['Ctrl+U D'], vs: ['Ctrl+R Ctrl+T'], vscode: ['Ctrl+; Ctrl+C'] }, menu: MENU(3),
  run: async () => void (await C()).runAtCaret(true),
});
registerAction({
  id: 'tests.runFile', title: 'Run Tests in Current File', category: 'Test', keys: { rider: ['Ctrl+U Ctrl+F'], vscode: ['Ctrl+; F'] }, menu: MENU(4),
  run: async () => void (await C()).runFile(false),
});
registerAction({
  id: 'tests.runLast', title: 'Repeat Last Test Run', category: 'Test', aliases: ['rerun tests'], keys: { rider: ['Ctrl+U L'], vs: ['Ctrl+R L'], vscode: ['Ctrl+; L'] }, menu: MENU(5),
  run: async () => void (await C()).runLast(),
});
registerAction({
  id: 'tests.rerunFailed', title: 'Rerun Failed Tests', category: 'Test', aliases: ['run failed tests'], keys: { rider: ['Ctrl+U F'], vs: ['Ctrl+R Ctrl+F'], vscode: ['Ctrl+; E'] }, menu: MENU(6),
  run: async () => { show(); (await C()).runFailed(); },
});
registerAction({ id: 'tests.cancel', title: 'Cancel Test Run', category: 'Test', icon: 'stop', menu: MENU(7), run: async () => void (await C()).cancel() });
registerAction({
  id: 'tests.discover', title: 'Refresh Tests (Discover)', category: 'Test', icon: 'refresh', menu: MENU(8),
  run: async () => void (await C()).refresh(),
});
registerAction({
  id: 'tests.toggleRunOnSave', title: 'Continuous Testing (Run Affected Tests on Save)', category: 'Test', menu: MENU(9),
  checked: () => getSetting<boolean>('tests.runOnSave'),
  run: () => void setSetting('tests.runOnSave', !getSetting<boolean>('tests.runOnSave')),
});

/** First C# document: install lenses / gutter / markers and scan the test projects (idle, cheap). */
let installedOnce = false;
const unsub = EditorService.onDidOpen(({ path }) => {
  if (installedOnce || !/\.cs$/i.test(path)) return;
  installedOnce = true;
  unsub();
  void import('./editorIntegration').then((m) => {
    m.installEditorIntegration();
    return import('./discovery').then((d) => d.discoverStatic());
  });
});
