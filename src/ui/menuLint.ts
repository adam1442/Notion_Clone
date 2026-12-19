import type { MenuItem } from './menuStore';
import { checkLabel, isCanonicalShortcut } from './menuLintRules';

export interface LintIssue {
  level: 'error' | 'warn' | 'info';
  path: string;
  message: string;
}

const MAX_TOP_LEVEL = 12;

/** Structural + content lint of one menu model. Pure; returns the issues (empty = clean). */
export function lintMenu(items: readonly MenuItem[], path = 'menu', top = true): LintIssue[] {
  const out: LintIssue[] = [];
  const seen = new Set<string>();
  const sel = items.filter((i) => !i.separator && !i.header);
  if (top && sel.length > MAX_TOP_LEVEL) out.push({ level: 'warn', path, message: `${sel.length} top-level entries (max ~${MAX_TOP_LEVEL}); move the rest into submenus` });
  items.forEach((it, n) => {
    const here = `${path} ▸ ${it.label || (it.separator ? '—' : it.id)}`;
    if (seen.has(it.id)) out.push({ level: 'error', path: here, message: `duplicate id “${it.id}”` });
    seen.add(it.id);
    if (it.separator) {
      if (n === 0 || n === items.length - 1) out.push({ level: 'warn', path: here, message: 'leading/trailing separator' });
      else if (items[n - 1]?.separator) out.push({ level: 'warn', path: here, message: 'consecutive separators' });
      return;
    }
    if (it.header) {
      if (n === items.length - 1 || items[n + 1]?.separator) out.push({ level: 'warn', path: here, message: 'header without items' });
      return;
    }
    for (const m of checkLabel(it.label)) out.push({ level: 'warn', path: here, message: m });
    if (it.shortcut && !isCanonicalShortcut(it.shortcut)) out.push({ level: 'info', path: here, message: `shortcut “${it.shortcut}” is not in Ctrl+Shift+F form` });
    if (it.submenu) {
      if (it.submenu.length === 0) out.push({ level: 'warn', path: here, message: 'empty submenu' });
      out.push(...lintMenu(it.submenu, here, false));
    }
  });
  // icon column: either (almost) everything has an icon or nothing does
  const withIcon = sel.filter((i) => i.icon || i.symbol).length;
  if (sel.length >= 4 && withIcon > 0 && withIcon < sel.length) out.push({ level: 'info', path, message: `${sel.length - withIcon} of ${sel.length} items have no icon` });
  return out;
}

const reported = new Set<string>();

/** Dev builds only: logs each distinct problem once per session. Called from `showContextMenu`. */
export function lintMenuDev(items: readonly MenuItem[]): void {
  for (const i of lintMenu(items)) {
    if (i.level === 'info') continue;
    const k = `${i.path}|${i.message}`;
    if (reported.has(k)) continue;
    reported.add(k);
    console.warn(`[menuLint] ${i.path}: ${i.message}`);
  }
}
