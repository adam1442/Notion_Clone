import { contextKeys } from '@/actions/contextKeys';
import { executeAction, isActionChecked, listActions } from '@/actions/registry';
import { getKeybindingLabel } from '@/actions/keymap/keymap';
import { useActionUsage } from '@/actions/usageStore';
import { MISS, collator, extractPositions, prepareQuery, scoreText, toRanges } from '../fuzzy';
import type { SearchProvider, SearchResult } from '../types';
import { closePopup } from '../popupStore';

/** Entries contributed by other features (agent 8 registers its settings definitions here → shown as "Settings: …"). */
export interface ExtraActionEntry { id: string; title: string; category?: string; aliases?: string[]; run(): void }
const sources = new Set<() => ExtraActionEntry[]>();
export function registerActionSearchSource(fn: () => ExtraActionEntry[]): () => void {
  sources.add(fn);
  return () => void sources.delete(fn);
}

interface Entry { id: string; title: string; category: string; aliases: string[]; shortcut?: string; checked?: boolean; disabled: boolean; run(): void }

function collect(): Entry[] {
  const out: Entry[] = [];
  for (const a of listActions()) {
    if (!a.title) continue;
    const when = contextKeys.evaluate(a.when?.replace(/\beditorFocus\b/g, 'hasEditor'));
    if (!when) continue;
    let disabled = false;
    try {
      disabled = a.enabled ? !a.enabled({ source: 'palette' }) : false;
    } catch {
      disabled = true;
    }
    out.push({
      id: a.id, title: a.title, category: a.category, aliases: a.aliases ?? [], shortcut: getKeybindingLabel(a.id), disabled,
      checked: a.checked ? isActionChecked(a, { source: 'palette' }) : undefined, run: () => void executeAction(a.id, undefined, 'palette'),
    });
  }
  for (const src of sources) for (const e of src()) out.push({ id: e.id, title: e.title, category: e.category ?? 'Settings', aliases: e.aliases ?? [], disabled: false, run: e.run });
  return out;
}

export const actionsProvider: SearchProvider = {
  id: 'actions',
  tab: 'actions',
  label: 'Actions',
  async search(query, signal, onBatch) {
    const q = prepareQuery(query);
    const counts = useActionUsage.getState().counts;
    const entries = collect();
    const results: SearchResult[] = [];
    for (const e of entries) {
      const usage = Math.min(240, Math.log2(1 + (counts[e.id] ?? 0)) * 60);
      let score: number;
      let ranges: [number, number][] | undefined;
      if (q.length === 0) score = usage;
      else {
        let s = scoreText(q, e.title);
        if (s !== MISS) ranges = toRanges(extractPositions(q, e.title));
        const sc = scoreText(q, `${e.category} ${e.title}`);
        if (sc !== MISS && (s === MISS || sc - 20 > s)) s = Math.max(s === MISS ? MISS : s, sc - 20);
        for (const al of e.aliases) {
          const sa = scoreText(q, al);
          if (sa !== MISS && (s === MISS || sa - 10 > s)) s = sa - 10;
        }
        if (s === MISS) continue;
        score = s + usage;
      }
      if (e.disabled) score -= 150;
      results.push({
        id: `action:${e.id}`, kind: 'action', title: e.title, titleRanges: ranges, detail: e.category, icon: undefined, shortcut: e.shortcut, checked: e.checked,
        disabled: e.disabled, score, group: 'Actions', run: () => (closePopup(), e.run()),
      });
    }
    results.sort((a, b) => b.score - a.score || collator.compare(a.title, b.title));
    if (!signal.aborted) onBatch(results.slice(0, 200));
  },
};
