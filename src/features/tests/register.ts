import { registerAction } from '@/actions/registry';
import { toolWindows } from '@/shell/toolWindows';
import { useLayout } from '@/state/layout.store';

// Unit Tests window — discovery (`--list-tests`), run all / selected / failed, TRX results.
toolWindows.register({ id: 'tests', title: 'Unit Tests', icon: 'flask', anchor: 'bottom', stripeGroup: 'bottom', defaultSize: 280, component: () => import('./TestsPanel') });
registerAction({ id: 'tests.open', title: 'Unit Tests', category: 'Tool Windows', run: () => useLayout.getState().showToolWindow('tests') });
registerAction({
  id: 'tests.runAll', title: 'Run All Tests', category: 'Test', defaultKeys: ['Ctrl+U Ctrl+L'],
  run: async () => {
    useLayout.getState().showToolWindow('tests');
    await (await import('./testsService')).runTests();
  },
});
registerAction({
  id: 'tests.discover', title: 'Discover Tests', category: 'Test',
  run: async () => {
    useLayout.getState().showToolWindow('tests');
    await (await import('./testsService')).discoverTests();
  },
});
registerAction({
  id: 'tests.rerunFailed', title: 'Rerun Failed Tests', category: 'Test',
  run: async () => {
    useLayout.getState().showToolWindow('tests');
    await (await import('./testsService')).rerunFailed();
  },
});
