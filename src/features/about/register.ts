import { registerAction } from '@/actions/registry';
import { platform } from '@/app/services';
import { DEFAULT_SIZES, useLayout } from '@/state/layout.store';
import { notify } from '@/state/notifications.store';
import { getSetting } from '@/features/settings/api';

registerAction({ id: 'app.about', title: 'About', category: 'Help', menu: { path: ['Help'], order: 90, group: 'about' }, run: () => void import('./dialogs').then((m) => m.showAbout()) });
registerAction({ id: 'app.shortcuts', title: 'Keyboard Shortcuts', category: 'Help', aliases: ['cheat sheet', 'keymap reference'], menu: { path: ['Help'], order: 10, group: 'help' }, run: () => void import('./dialogs').then((m) => m.showShortcuts()) });
registerAction({
  id: 'perf.startupProfiler',
  title: 'Startup Profiler',
  category: 'Help',
  
  menu: { path: ['Help'], order: 20, group: 'help' },
  run: () => void import('./dialogs').then((m) => m.showStartupProfiler()),
});
registerAction({
  id: 'window.resetLayout',
  title: 'Reset Layout',
  category: 'View',
  aliases: ['restore default layout'],
  menu: { path: ['View', 'Appearance'], order: 90, group: 'layout' },
  run: () => {
    useLayout.setState({ sizes: { ...DEFAULT_SIZES }, active: { left: 'explorer', right: null, bottom: null }, stripeOrder: {} });
    notify({ kind: 'info', title: 'Layout reset', timeoutMs: 2000 });
  },
});
registerAction({
  id: 'app.openSettingsFolder',
  title: 'Open Settings Folder',
  category: 'File',
  run: async () => {
    const p = platform();
    const info = await p.system.info();
    if (!p.system.capabilities.nativeFs) { notify({ kind: 'info', title: 'Settings folder', message: 'The web preview keeps settings in browser storage; the desktop app uses the portable data directory.' }); return; }
    await p.system.revealInOsExplorer(info.appDataDir);
  },
});
