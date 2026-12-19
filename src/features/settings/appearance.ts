import { setLogLevel, type LogLevel } from '@/core/log';
import { useSettings } from '@/state/settings.store';
import { setMenuPrefs } from '@/ui/menuPrefs';

const DEFAULT_STRIPE = 40;

export const ACCENT_PRESETS: Record<string, string> = { blue: '#3370e6', indigo: '#4f5bd5', violet: '#7c4ddb', teal: '#0a7d74', green: '#287f45', orange: '#b35a0a', red: '#d2403f', pink: '#c23b7b' };

/** Black or white, whichever reads better on `hex` (WCAG relative luminance). */
export function readableOn(hex: string): string {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const lum = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const white = 1.05 / (lum + 0.05);
  const dark = (lum + 0.05) / 0.0587; // #17181a has relative luminance ≈ 0.0087
  return white >= dark ? '#ffffff' : '#17181a';
}

const oneOf = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(v as T) ? (v as T) : fallback);

/** Applies appearance settings to the document root (CSS variables / data attributes). Returns an uninstall function. */
export function installAppearance(): () => void {
  const root = document.documentElement;
  let last = '';
  const apply = (v: Record<string, unknown>): void => {
    const font = typeof v['appearance.uiFont'] === 'string' ? (v['appearance.uiFont'] as string).trim() : '';
    const size = typeof v['appearance.uiFontSize'] === 'number' ? (v['appearance.uiFontSize'] as number) : 13;
    const zoom = typeof v['appearance.zoom'] === 'number' ? (v['appearance.zoom'] as number) : 100;
    const compact = v['appearance.compactMode'] === true;
    const stripe = v['appearance.stripeSize'] === 'compact' ? 32 : DEFAULT_STRIPE;
    const power = v['system.powerSave'] === true;
    const cv = v['experimental.contentVisibility'] !== false;
    const level = (['debug', 'info', 'warn', 'error'].includes(String(v['advanced.logLevel'])) ? v['advanced.logLevel'] : 'info') as LogLevel;
    const density = oneOf(v['ui.density'], ['compact', 'default', 'comfortable'] as const, 'default');
    const corners = oneOf(v['ui.cornerStyle'], ['sharp', 'default', 'round'] as const, 'default');
    const reduce = v['appearance.reduceMotion'] === true || power;
    const anim = reduce ? 'none' : oneOf(v['ui.animations'], ['full', 'reduced', 'none'] as const, 'full');
    const accentKey = String(v['ui.accent'] ?? 'blue');
    const custom = String(v['ui.accentCustom'] ?? '');
    const accent = accentKey === 'custom' ? (/^#[0-9a-f]{6}$/i.test(custom) ? custom.toLowerCase() : ACCENT_PRESETS.blue) : (ACCENT_PRESETS[accentKey] ?? ACCENT_PRESETS.blue);
    const menus = [v['ui.menus.icons'] !== false, v['ui.menus.shortcuts'] !== false, v['ui.menus.mnemonics'] !== false, v['ui.menus.showDisabled'] === 'hide' ? 'hide' : 'dim'] as const;
    const sig = JSON.stringify([font, size, zoom, compact, stripe, power, cv, level, density, corners, anim, accent, menus]);
    if (sig === last) return;
    last = sig;
    if (font) root.style.setProperty('--font-ui', `${font.includes(',') ? font : `'${font}'`}, 'Vazirmatn Variable', system-ui, sans-serif`);
    else root.style.removeProperty('--font-ui');
    root.style.setProperty('--fs-ui', `${size}px`);
    root.style.setProperty('--w-stripe', `${stripe}px`);
    root.style.zoom = zoom === 100 ? '' : String(zoom / 100);
    root.dataset.compact = String(compact);
    root.dataset.density = compact && density === 'default' ? 'compact' : density;
    root.dataset.corners = corners;
    root.dataset.animations = anim;
    if (accent === ACCENT_PRESETS.blue) {
      root.style.removeProperty('--accent');
      root.style.removeProperty('--accent-fg');
    } else {
      root.style.setProperty('--accent', accent);
      root.style.setProperty('--accent-fg', readableOn(accent));
    }
    setMenuPrefs({ icons: menus[0], shortcuts: menus[1], mnemonics: menus[2], showDisabled: menus[3] });
    root.dataset.powerSave = String(power);
    root.dataset.containment = String(cv);
    setLogLevel(level);
  };
  apply(useSettings.getState().values);
  return useSettings.subscribe((s, prev) => { if (s.values !== prev.values) apply(s.values); });
}
