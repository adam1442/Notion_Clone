/** Appearance ▸ Menus options. Plain module state (no store): menus read it when they open; `installAppearance` writes it. */
export interface MenuPrefs {
  /** Show the 20 px icon column. */
  icons: boolean;
  /** Show keyboard shortcuts on the right. */
  shortcuts: boolean;
  /** `dim`: disabled items stay visible (only `hideWhenDisabled` ones vanish); `hide`: all disabled items vanish. */
  showDisabled: 'dim' | 'hide';
  /** Underline mnemonic letters when the menu is opened with the keyboard / Alt. */
  mnemonics: boolean;
}

let prefs: MenuPrefs = { icons: true, shortcuts: true, showDisabled: 'dim', mnemonics: true };

export const getMenuPrefs = (): MenuPrefs => prefs;
export function setMenuPrefs(next: Partial<MenuPrefs>): void {
  prefs = { ...prefs, ...next };
}
