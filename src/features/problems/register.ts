import { registerAction } from '@/actions/registry';
import { statusBarWidgets } from '@/shell/statusBarWidgets';
import { toolWindows } from '@/shell/toolWindows';
import { useLayout } from '@/state/layout.store';
import { BuildStatusWidget, ProblemCountsWidget } from './widgets';

// Agent 5: merged LSP + build diagnostics.
toolWindows.register({ id: 'problems', category: 'Code', defaultVisible: true, description: 'Errors and warnings from the language server and builds.', title: 'Problems', icon: 'problems', anchor: 'bottom', stripeGroup: 'bottom', defaultSize: 260, shortcutIndex: 6, component: () => import('./ProblemsPanel') });
statusBarWidgets.register({ id: 'build-status', title: 'Build Status', align: 'left', priority: 30, component: BuildStatusWidget });
statusBarWidgets.register({ id: 'problem-counts', title: 'Problem Counters', align: 'left', priority: 40, component: ProblemCountsWidget });
registerAction({ id: 'problems.open', title: 'Problems', category: 'Tool Windows', run: () => useLayout.getState().showToolWindow('problems') });
