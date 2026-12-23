import './marketplace/register';
import { registerAction } from '@/actions/registry';
import { registerSettingsPage } from '@/features/settings/registry';
import { statusBarWidgets } from '@/shell/statusBarWidgets';
import { PluginsStatusWidget } from './statusWidget';

/**
 * Startup footprint of the Plugin Manager: this file, the (null-rendering) status widget and the action descriptors.
 * Everything else sits behind dynamic imports and is only fetched when the page or a command is used.
 */
const load = (): Promise<typeof import('./actions')> => import('./actions');

registerSettingsPage({
  path: ['Plugins'],
  title: 'Plugins',
  keywords: ['plugin', 'extension', 'marketplace', 'kplugin', 'install', 'safe mode', 'addon'],
  load: () => import('./PluginsPage'),
  showForm: false,
});

interface ShowArgs {
  id?: string;
  query?: string;
}

/** `plugins.manage` accepts a plugin id string (`plugins.show <id>`) or `{ id?, query? }`. */
const asShowArgs = (a: unknown): ShowArgs => (typeof a === 'string' ? { id: a } : a && typeof a === 'object' ? (a as ShowArgs) : {});

registerAction({
  id: 'plugins.manage',
  title: 'Plugins…',
  category: 'Plugins',
  icon: 'puzzle',
  aliases: ['plugin manager', 'extensions', 'marketplace', 'manage plugins'],
  menu: { path: ['Tools'], order: 90, group: 'plugins' },
  run: async (_c, a) => (await load()).showPluginsPage(asShowArgs(a)),
});
registerAction({
  id: 'plugins.show',
  title: 'Show Plugin Details',
  category: 'Plugins',
  aliases: ['plugin details', 'show plugin'],
  run: async (_c, a) => (await load()).showPluginsPage(asShowArgs(a)),
});
registerAction({
  id: 'plugins.installFromFile',
  title: 'Install Plugin from File…',
  category: 'Plugins',
  aliases: ['kplugin', 'install plugin', 'add plugin'],
  menu: { path: ['Tools'], order: 91, group: 'plugins' },
  run: async () => {
    const m = await load();
    m.showPluginsPage();
    await m.installFromFile();
  },
});
registerAction({
  id: 'plugins.enableAll',
  title: 'Enable All Third-Party Plugins',
  category: 'Plugins',
  run: async () => (await load()).setAllThirdParty(true),
});
registerAction({
  id: 'plugins.disableAll',
  title: 'Disable All Third-Party Plugins',
  category: 'Plugins',
  aliases: ['turn off plugins'],
  run: async () => (await load()).setAllThirdParty(false),
});
registerAction({
  id: 'plugins.reloadWindow',
  title: 'Reload Window',
  category: 'Plugins',
  aliases: ['restart ide', 'reload plugins'],
  run: async () => (await load()).reloadWindow(),
});
registerAction({
  id: 'plugins.openFolder',
  title: 'Open Plugins Folder',
  category: 'Plugins',
  aliases: ['reveal plugins', 'plugins directory'],
  run: async () => (await load()).openPluginsFolder(),
});
registerAction({
  id: 'plugins.safeMode.toggle',
  title: 'Toggle Plugin Safe Mode',
  category: 'Plugins',
  aliases: ['safe mode', 'disable plugins'],
  run: async () => (await load()).toggleSafeMode(),
});

statusBarWidgets.register({ id: 'plugins.attention', title: 'Plugins', align: 'right', priority: 30, component: PluginsStatusWidget });
