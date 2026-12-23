import { themeCss, type ResolvedTheme } from './model';

export const BOOT_CACHE_KEY = 'kk:theme';
export const STYLE_ID = 'kk-theme';

/** Writes the theme's CSS variables into `<style id="kk-theme">`, sets `data-theme` and caches both for the next start (index.html restores them). */
export function writeThemeStyle(t: ResolvedTheme): void {
  const css = themeCss(t);
  let el = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
  if (!el) { el = document.createElement('style'); el.id = STYLE_ID; document.head.appendChild(el); }
  if (el.textContent !== css) el.textContent = css;
  document.documentElement.dataset.theme = t.type;
  try { localStorage.setItem(BOOT_CACHE_KEY, JSON.stringify({ type: t.type, css })); } catch { /* storage unavailable */ }
}
