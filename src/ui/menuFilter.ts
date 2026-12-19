import type { MenuItem } from './menuStore';

const selectable = (i: MenuItem): boolean => !i.separator && !i.header;

/** Number of real (non-separator, non-header) items. */
export const countSelectable = (items: readonly MenuItem[]): number => items.filter(selectable).length;

/**
 * Filters by label (case-insensitive substring, `&` mnemonics ignored). `pinned` items always stay. Headers and separators
 * that would end up without neighbours are dropped; the `sticky` footer keeps its position at the end.
 */
export function filterMenuItems(items: readonly MenuItem[], query: string): MenuItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...items];
  const keep = items.filter((i) => (selectable(i) ? i.pinned === true || i.label.replace(/&(?!&)/g, '').toLowerCase().includes(q) : true));
  const out: MenuItem[] = [];
  for (let n = 0; n < keep.length; n++) {
    const it = keep[n];
    if (it.header) {
      // keep a header only if a selectable, non-pinned-or-pinned item follows before the next header/separator
      let m = n + 1;
      while (m < keep.length && !keep[m].header && !keep[m].separator && !selectable(keep[m])) m++;
      if (m >= keep.length || !selectable(keep[m])) continue;
    }
    if (it.separator && (out.length === 0 || out[out.length - 1].separator)) continue;
    out.push(it);
  }
  while (out.length && out[out.length - 1].separator) out.pop();
  return out;
}
