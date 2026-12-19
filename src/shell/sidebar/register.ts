import { registerAction } from '@/actions/registry';
import { registerSettings, registerSettingsPage } from '@/features/settings/registry';
import { useLayout } from '@/state/layout.store';
import { notify } from '@/state/notifications.store';
import { PRESET_IDS, PRESETS } from '@/state/sidebar';
import { showContextMenu } from '@/ui/menuStore';
import { SIDEBAR_DEFINITIONS } from './prefs';
import { applyPreset, hideAllExceptActive, openSidebarSettings, resetToDefault, showAll, SIDEBAR_SETTINGS_PAGE } from './sidebarActions';
import { STRIPE_MENU_OPTIONS, buildAllWindowsMenu } from './stripeMenu';

/** Sidebar (tool window stripe) registrations: settings, the Tool Windows settings page, actions. See docs/SIDEBAR.md. */
registerSettings(SIDEBAR_DEFINITIONS);
registerSettingsPage({
  path: SIDEBAR_SETTINGS_PAGE, title: 'Tool Windows',
  keywords: ['sidebar', 'stripe', 'tool windows', 'icons', 'tool window', 'activity bar', 'alt+1', 'preset', 'compact', 'hover'],
  load: () => import('./SidebarSettingsPage'), showForm: true,
});

const MENU = ['View', 'Sidebar'];
const ALIASES = ['sidebar', 'stripe', 'tool windows', 'icons'];

registerAction({ id: 'sidebar.customize', title: 'Customize Sidebar…', category: 'View', aliases: [...ALIASES, 'customize', 'tool window icons'], menu: { path: MENU, order: 1, group: 'a' }, run: openSidebarSettings });
registerAction({
  id: 'sidebar.allToolWindows', title: 'All Tool Windows…', category: 'View', icon: 'more-h', aliases: [...ALIASES, 'open tool window'],
  keys: { rider: ['Ctrl+Alt+Shift+W'], vs: ['Ctrl+Alt+Shift+W'], vscode: ['Ctrl+Alt+Shift+W'] },
  menu: { path: MENU, order: 2, group: 'a' },
  run: () => showContextMenu({ clientX: 56, clientY: 96 }, buildAllWindowsMenu, STRIPE_MENU_OPTIONS),
});
registerAction({ id: 'sidebar.showAll', title: 'Sidebar: Show All Tool Windows', category: 'View', aliases: ALIASES, menu: { path: MENU, order: 10, group: 'b' }, run: showAll });
registerAction({ id: 'sidebar.hideAllExceptActive', title: 'Sidebar: Hide All Except Active', category: 'View', aliases: ALIASES, menu: { path: MENU, order: 11, group: 'b' }, run: hideAllExceptActive });
registerAction({ id: 'sidebar.reset', title: 'Sidebar: Reset to Default', category: 'View', aliases: ALIASES, menu: { path: MENU, order: 12, group: 'b' }, run: resetToDefault });
PRESET_IDS.forEach((p, i) => registerAction({
  id: `sidebar.preset.${p}`, title: `Sidebar Preset: ${PRESETS[p].title}`, category: 'View', aliases: [...ALIASES, 'preset', PRESETS[p].title],
  menu: { path: [...MENU, 'Presets'], order: 20 + i, group: 'p' }, run: () => applyPreset(p),
}));
registerAction({
  id: 'sidebar.showMigrationDialog', title: 'Sidebar: Show “Customize your sidebar” Dialog', category: 'View', aliases: [...ALIASES, 'migration', 'first run'],
  run: () => useLayout.setState((s) => ({ sidebar: { ...s.sidebar, pending: true } })),
});
registerAction({
  id: 'sidebar.runSelfChecks', title: 'Sidebar: Run Self-Checks', category: 'Settings', aliases: ['stripe', 'self test'],
  run: async () => {
    const r = (await import('./sidebarChecks')).runSidebarChecks();
    notify({ kind: r.failed.length ? 'error' : 'success', title: `Sidebar self-checks: ${r.passed} passed, ${r.failed.length} failed`, message: r.failed.slice(0, 6).join('\n') || undefined });
  },
});
