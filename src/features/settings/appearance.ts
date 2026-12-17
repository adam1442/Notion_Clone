import { setLogLevel, type LogLevel } from '@/core/log';
import { useSettings } from '@/state/settings.store';

const DEFAULT_STRIPE = 40;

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
    const sig = JSON.stringify([font, size, zoom, compact, stripe, power, cv, level]);
    if (sig === last) return;
    last = sig;
    if (font) root.style.setProperty('--font-ui', `${font.includes(',') ? font : `'${font}'`}, 'Vazirmatn Variable', system-ui, sans-serif`);
    else root.style.removeProperty('--font-ui');
    root.style.setProperty('--fs-ui', `${size}px`);
    root.style.setProperty('--w-stripe', `${stripe}px`);
    root.style.zoom = zoom === 100 ? '' : String(zoom / 100);
    root.dataset.compact = String(compact);
    root.dataset.powerSave = String(power);
    root.dataset.containment = String(cv);
    setLogLevel(level);
  };
  apply(useSettings.getState().values);
  return useSettings.subscribe((s, prev) => { if (s.values !== prev.values) apply(s.values); });
}
