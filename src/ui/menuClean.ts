import type { MenuItem } from './menuStore';
import type { MenuPrefs } from './menuPrefs';
import { guessIcon } from './menuIcons';

const isSel = (i: MenuItem): boolean => !i.separator && !i.header;

function withGuessedIcon(it: MenuItem): MenuItem {
  const icon = guessIcon(it.label);
  return icon ? { ...it, icon } : it;
}

function tidy(list: readonly MenuItem[], prefs: MenuPrefs): MenuItem[] {
  const mapped: MenuItem[] = [];
  for (const it of list) {
    if (!isSel(it)) {
      mapped.push(it);
      continue;
    }
    if (it.disabled && (it.hideWhenDisabled || prefs.showDisabled === 'hide')) continue;
    if (it.submenu) {
      const sub = cleanMenu(it.submenu, prefs);
      if (!sub.some(isSel)) continue; // empty submenu (or all children hidden)
      const base = sub === it.submenu ? it : { ...it, submenu: sub };
      mapped.push(prefs.icons && !it.icon && !it.symbol ? withGuessedIcon(base) : base);
      continue;
    }
    mapped.push(prefs.icons && !it.icon && !it.symbol && it.checked === undefined ? withGuessedIcon(it) : it);
  }
  const out: MenuItem[] = [];
  for (let n = 0; n < mapped.length; n++) {
    const it = mapped[n];
    if (it.header) {
      // a header needs at least one item before the next header/separator
      const next = mapped[n + 1];
      if (!next || next.separator || next.header) continue;
    }
    if (it.separator && (out.length === 0 || out[out.length - 1].separator)) continue;
    out.push(it);
  }
  while (out.length > 0 && out[out.length - 1].separator) out.pop();
  return out;
}

/**
 * Auto-clean applied to every menu model right before it opens (and after each keep-open refresh):
 * hides empty submenus, hides disabled items per `ui.menus.showDisabled` / `hideWhenDisabled`, drops headers without items,
 * collapses consecutive separators and removes leading / trailing separators. The `sticky` footer is cleaned separately.
 */
export function cleanMenu(items: readonly MenuItem[], prefs: MenuPrefs): MenuItem[] {
  const body = items.filter((i) => !i.sticky);
  const sticky = items.filter((i) => i.sticky);
  return sticky.length > 0 ? [...tidy(body, prefs), ...tidy(sticky, prefs)] : tidy(body, prefs);
}
