import { registerAction } from '@/actions/registry';
import { platform } from '@/app/services';
import { useLayout } from '@/state/layout.store';
import { toolWindows } from '@/shell/toolWindows';
import { terminals } from './terminalStore';

// Agent 5: xterm.js terminal (lazy). The PTY is `PtyService` — simulated in the browser, native on desktop.
toolWindows.register({ id: 'terminal', category: 'Tools', defaultVisible: true, description: 'Integrated terminal.', title: 'Terminal', icon: 'terminal', anchor: 'bottom', stripeGroup: 'bottom', defaultSize: 260, component: () => import('./TerminalPanel') });

registerAction({ id: 'terminal.toggle', title: 'Terminal', category: 'Tool Windows', defaultKeys: ['Alt+F12'], run: () => useLayout.getState().toggleToolWindow('terminal') });
registerAction({
  id: 'terminal.new', title: 'New Terminal Tab', category: 'Terminal', defaultKeys: ['Ctrl+Shift+Backquote'],
  run: async () => {
    useLayout.getState().showToolWindow('terminal');
    await terminals.create();
  },
});
registerAction({
  id: 'terminal.split', title: 'Split Terminal Right', category: 'Terminal', defaultKeys: ['Ctrl+Shift+5'],
  run: async () => {
    useLayout.getState().showToolWindow('terminal');
    await terminals.split();
  },
});
registerAction({
  id: 'terminal.openAt', title: 'Open in Terminal', category: 'Terminal',
  run: async (ctx) => {
    const a = ctx.args as { path?: string; isFile?: boolean } | undefined;
    if (!a?.path) return void useLayout.getState().showToolWindow('terminal');
    useLayout.getState().showToolWindow('terminal');
    // Explorer passes files and folders alike: a file opens the terminal in its directory.
    const isFile = a.isFile ?? (await platform().fs.stat(a.path).catch(() => null))?.kind === 'file';
    await terminals.openAt(a.path, isFile);
  },
});

import { registerSettings } from '@/features/settings/registry';
import { adaptLegacy } from '@/features/settings/adapters';
import { ALL_TOOL_SETTING_DEFS } from '@/features/dotnet/toolSettings';
registerSettings(adaptLegacy(ALL_TOOL_SETTING_DEFS));
