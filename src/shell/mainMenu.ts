import { executeAction } from '@/actions/registry';
import { buildMainMenuItems } from '@/actions/menuModel';
import { useKeymap, SCHEME_TITLES } from '@/actions/keymap/keymap';
import { KEYMAP_SCHEMES } from '@/actions/types';
import { useSettings } from '@/state/settings.store';
import { menuSeparator, type MenuItem } from '@/ui/contextMenu';

function themeItems(): MenuItem[] {
  const { theme, setTheme } = useSettings.getState();
  return [
    { id: 'theme-dark', label: 'Dark', checked: theme === 'dark', run: () => setTheme('dark') },
    { id: 'theme-light', label: 'Light', checked: theme === 'light', run: () => setTheme('light') },
  ];
}

/** Rider-style hamburger menu: File, Edit, View, Navigate, Code, Refactor, Build, Run, Tools, Git, Window, Help — generated from the action registry. */
export const buildMainMenu = (): MenuItem[] => buildMainMenuItems();

export function buildSettingsMenu(): MenuItem[] {
  const { reduceMotion, setReduceMotion } = useSettings.getState();
  const scheme = useKeymap.getState().scheme;
  return [
    { id: 'theme', label: 'Theme', icon: 'sun', submenu: themeItems() },
    { id: 'keymap', label: 'Keymap', submenu: KEYMAP_SCHEMES.map((s) => ({ id: s, label: SCHEME_TITLES[s], checked: scheme === s, run: () => useKeymap.getState().setScheme(s) })) },
    { id: 'motion', label: 'Reduce Motion', checked: reduceMotion, run: () => setReduceMotion(!reduceMotion) },
    { id: 'menubar', label: 'Show Main Menu in Separate Toolbar', checked: useSettings.getState().values['ui.mainMenuSeparateToolbar'] === true, run: () => void executeAction('view.mainMenuToolbar') },
    menuSeparator('s1'),
    { id: 'settings', label: 'Settings…', icon: 'settings', shortcut: undefined, run: () => void executeAction('app.settings') },
  ];
}
