import { create } from 'zustand';
import { BUILTIN_THEMES, DEFAULT_THEME_ID, resolveTheme, type ResolvedTheme } from './model';

interface ActiveState { theme: ResolvedTheme; /** Bumped on every (re)apply, even when the id is unchanged (hot reload). */ version: number }

const initial = resolveTheme('islands-dark', BUILTIN_THEMES[DEFAULT_THEME_ID.dark], (id) => BUILTIN_THEMES[id]);

/** The resolved theme in effect. Everything that renders theme data (Monaco, icons, scheme editor) reads this. */
export const useActiveTheme = create<ActiveState>(() => ({ theme: initial, version: 0 }));
export const getActiveTheme = (): ResolvedTheme => useActiveTheme.getState().theme;
export const setActiveTheme = (theme: ResolvedTheme): void => useActiveTheme.setState((s) => ({ theme, version: s.version + 1 }));

/** Theme id → type, for the settings store (which must not import the manager). */
const types = new Map<string, 'dark' | 'light'>([['islands-dark', 'dark'], ['islands-light', 'light']]);
export const themeTypeOf = (id: string): 'dark' | 'light' | undefined => types.get(id);
export function setKnownThemeTypes(entries: Iterable<[string, 'dark' | 'light']>): void {
  types.clear();
  for (const [k, v] of entries) types.set(k, v);
}

/** `appearance.theme` (a theme id, a legacy `dark` / `light`, or `system`) → the id of the theme to use. */
export function resolveThemeId(values: Record<string, unknown>, systemDark: boolean): string {
  const v = values['appearance.theme'];
  const pick = (key: string, fallback: string): string => (typeof values[key] === 'string' && values[key] ? (values[key] as string) : fallback);
  if (v === 'system') return systemDark ? pick('appearance.systemDarkTheme', 'islands-dark') : pick('appearance.systemLightTheme', 'islands-light');
  if (v === 'light') return 'islands-light';
  if (typeof v !== 'string' || v === 'dark' || !v) return 'islands-dark';
  return v;
}
