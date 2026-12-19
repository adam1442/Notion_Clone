/** Language / script helpers shared by the worker, the tokenizer and the service. Pure. */
export type Script = 'latin' | 'arabic';

const ARABIC_LANGS = new Set(['fa', 'ar', 'ur', 'ps', 'ckb', 'ku', 'sd', 'ug']);
export const ZWNJ = '\u200c';

export const scriptOfLang = (lang: string): Script => (ARABIC_LANGS.has(lang.toLowerCase().split(/[-_]/)[0]) ? 'arabic' : 'latin');
export const scriptOfWord = (w: string): Script => (/[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/.test(w) ? 'arabic' : 'latin');

/** Folder names under data/dictionaries/: `fa`, `fa-IR`, `en_GB` … (no path separators, no dots). */
export const isSafeLang = (l: string): boolean => /^[A-Za-z]{2,3}([-_][A-Za-z0-9]{2,8})?$/.test(l);

/**
 * Persian normalisation before lookup: Arabic yeh/kaf/alef-maqsura → Persian letters, tatweel and harakat removed,
 * ZWNJ collapsed and trimmed (a ZWNJ at the edge of a word is never meaningful).
 */
export function normalizeFa(w: string): string {
  return w
    .replace(/\u064A/g, '\u06CC')
    .replace(/\u0643/g, '\u06A9')
    .replace(/\u0649/g, '\u06CC')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/\u200c{2,}/g, ZWNJ)
    .replace(/^\u200c+|\u200c+$/g, '');
}

/** Candidate spellings for one lookup (ZWNJ is often typed as nothing or as a space-less join). */
export function lookupForms(w: string): string[] {
  const forms = [w];
  if (w.includes(ZWNJ)) forms.push(w.replace(/\u200c/g, ''));
  return forms;
}

/** Messages between the main thread and the worker. */
export type WorkerRequest =
  | { t: 'load'; id: number; lang: string; aff?: string; dic?: string }
  | { t: 'check'; id: number; script: Script; words: string[] }
  | { t: 'suggest'; id: number; script: Script; word: string; limit: number }
  | { t: 'unload'; id: number; lang: string };

export type WorkerReply =
  | { t: 'loaded'; id: number; lang: string; estBytes: number }
  | { t: 'checked'; id: number; bad: string[]; covered: boolean }
  | { t: 'suggested'; id: number; list: string[] }
  | { t: 'unloaded'; id: number }
  | { t: 'error'; id: number; message: string };
