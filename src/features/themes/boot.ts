import { BUILTIN_THEMES, DEFAULT_THEME_ID, resolveTheme } from './model';
import { STYLE_ID, writeThemeStyle } from './style';

/** Imported first by main.tsx: guarantees CSS variables exist before the first paint (index.html already restores the cached theme). */
if (typeof document !== 'undefined' && !document.getElementById(STYLE_ID)) {
  writeThemeStyle(resolveTheme('islands-dark', BUILTIN_THEMES[DEFAULT_THEME_ID.dark], (id) => BUILTIN_THEMES[id]));
}
