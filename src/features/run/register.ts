import { toolWindows } from '@/shell/toolWindows';
import { registerRunActions } from './actions';

// Agent 5: Run console + Build output (tool windows are lazy; xterm/virtual logs load on first open).
toolWindows.register({ id: 'run', category: 'Run & Debug', defaultVisible: true, description: 'Output of the running application.', title: 'Run', icon: 'run', anchor: 'bottom', stripeGroup: 'bottom', defaultSize: 260, shortcutIndex: 4, component: () => import('./RunPanel') });
toolWindows.register({ id: 'build', category: 'Run & Debug', defaultVisible: false, description: 'Build output.', title: 'Build', icon: 'build', anchor: 'bottom', stripeGroup: 'bottom', defaultSize: 260, component: () => import('../build/BuildPanel') });
registerRunActions();
