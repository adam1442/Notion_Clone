import type { MenuItem } from './contextMenu';

export interface LabelParts { before: string; mn: string; after: string; key: string }

/**
 * `&Copy` marks C as the mnemonic (`&&` = literal ampersand). Items without a marker get the first letter/digit that is
 * still free (the Windows behaviour), so every item is reachable with Alt+letter.
 */
export function labelParts(items: readonly MenuItem[]): LabelParts[] {
  const used = new Set<string>();
  const parsed = items.map((it) => {
    let text = '';
    let mnIndex = -1;
    const l = it.label;
    for (let i = 0; i < l.length; i++) {
      if (l[i] === '&' && l[i + 1] === '&') {
        text += '&';
        i++;
      } else if (l[i] === '&' && /[\p{L}\p{N}]/u.test(l[i + 1] ?? '') && mnIndex < 0) {
        mnIndex = text.length;
      } else text += l[i];
    }
    if (mnIndex >= 0) used.add(text[mnIndex].toLowerCase());
    return { it, text, mnIndex };
  });
  return parsed.map(({ it, text, mnIndex }) => {
    let idx = mnIndex;
    if (idx < 0 && !it.separator && !it.disabled) {
      for (let i = 0; i < text.length; i++) {
        const c = text[i].toLowerCase();
        if (/[\p{L}\p{N}]/u.test(c) && !used.has(c)) {
          used.add(c);
          idx = i;
          break;
        }
      }
    }
    return idx < 0 ? { before: text, mn: '', after: '', key: '' } : { before: text.slice(0, idx), mn: text[idx], after: text.slice(idx + 1), key: text[idx].toLowerCase() };
  });
}
