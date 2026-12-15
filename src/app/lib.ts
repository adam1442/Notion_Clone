// Types, persisted state (localStorage), Persian normalisation and full-text search.
import raw from '../generated/content.json';

export interface TocNode {
  id: string; title: string; titleFa: string | null; url?: string;
  status?: 'todo' | 'companion' | 'done'; children?: TocNode[];
}
export interface Heading { id: string; text: string; level: number }
export interface Page {
  id: string; title: string; titleFa: string | null; url: string; chapter: string;
  status: 'companion' | 'done'; html: string; headings: Heading[]; text: string; minutes: number;
}
export interface GlossaryTerm { term: string; fa: string; aliases?: string[] }
export interface Data { toc: TocNode[]; glossary: GlossaryTerm[]; pages: Record<string, Page> }

export const data = raw as unknown as Data;

// ---- table of contents helpers
export interface Leaf extends TocNode { chapterId: string; chapterTitle: string }
export const leaves: Leaf[] = [];
const META = new Set(['Code-repository', 'Translations', 'Privacy', 'About']);
export const metaLinks: TocNode[] = data.toc.filter((n) => META.has(n.id));
export const courseToc: TocNode[] = data.toc.filter((n) => !META.has(n.id));
(function collect(nodes: TocNode[], ch?: TocNode) {
  for (const n of nodes) {
    if (n.children) collect(n.children, ch ?? n);
    else leaves.push({ ...n, chapterId: ch?.id ?? n.id, chapterTitle: ch ? ch.titleFa || ch.title : n.titleFa || n.title });
  }
})(courseToc);
export const leafById = new Map(leaves.map((l) => [l.id, l]));
export const leafIds = (n: TocNode): string[] => (n.children ? n.children.flatMap(leafIds) : [n.id]);
export const pageTitle = (n: { title: string; titleFa: string | null }) => n.titleFa || n.title;

// ---- persisted state
const KEY = 'loglfa:v1';
interface State { theme: 'light' | 'dark' | null; fontSize: number; read: string[]; bookmarks: string[]; last: string | null }
const defaults: State = { theme: null, fontSize: 18, read: [], bookmarks: [], last: null };
let state: State = { ...defaults };
try { state = { ...defaults, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { /* private mode: keep defaults */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* ignore */ } };
export const store = {
  get theme() { return state.theme ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'); },
  setTheme(t: 'light' | 'dark') { state.theme = t; save(); },
  get fontSize() { return state.fontSize; },
  setFontSize(n: number) { state.fontSize = Math.min(26, Math.max(14, n)); save(); },
  isRead: (id: string) => state.read.includes(id),
  toggleRead(id: string) { state.read = state.read.includes(id) ? state.read.filter((x) => x !== id) : [...state.read, id]; save(); },
  isBookmarked: (id: string) => state.bookmarks.includes(id),
  toggleBookmark(id: string) { state.bookmarks = state.bookmarks.includes(id) ? state.bookmarks.filter((x) => x !== id) : [...state.bookmarks, id]; save(); },
  get bookmarks() { return state.bookmarks; },
  get last() { return state.last; },
  setLast(id: string) { state.last = id; save(); },
};

// ---- Persian normalisation (for search and glossary matching)
const DIGITS: Record<string, string> = {};
'۰۱۲۳۴۵۶۷۸۹'.split('').forEach((c, i) => (DIGITS[c] = String(i)));
'٠١٢٣٤٥٦٧٨٩'.split('').forEach((c, i) => (DIGITS[c] = String(i)));
export function normalizeFa(s: string): string {
  return s
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '') // harakat, dagger alef, tatweel
    .replace(/\u200c|\u200d|\u200f|\u200e/g, '') // ZWNJ / ZWJ / direction marks: میشود == می‌شود
    .replace(/[يىئ]/g, (c) => (c === 'ئ' ? 'ی' : 'ی')).replace(/ك/g, 'ک').replace(/ة/g, 'ه')
    .replace(/[أإآٱ]/g, 'ا').replace(/ؤ/g, 'و')
    .replace(/[۰-۹٠-٩]/g, (d) => DIGITS[d])
    .toLowerCase().replace(/\s+/g, ' ').trim();
}

// ---- search
interface Entry { id: string; title: string; sub: string; nTitle: string; nHead: string; nText: string; words: string[]; status: string; chapter: string }
const entries: Entry[] = leaves.map((l) => {
  const p = data.pages[l.id];
  const t = p?.text || '';
  return {
    id: l.id, title: pageTitle(l), sub: l.title, status: l.status || 'todo', chapter: l.chapterTitle,
    nTitle: normalizeFa(`${l.title} ${l.titleFa || ''} ${l.chapterTitle}`),
    nHead: normalizeFa((p?.headings || []).map((h) => h.text).join(' ')),
    nText: normalizeFa(t), words: t ? t.split(' ') : [],
  };
});
export interface Hit { id: string; title: string; sub: string; chapter: string; status: string; snippet: string }
const escHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export function search(q: string, limit = 12): Hit[] {
  const toks = normalizeFa(q).split(' ').filter(Boolean);
  if (!toks.length) return [];
  const hits: (Hit & { score: number })[] = [];
  for (const e of entries) {
    let score = 0; let ok = true;
    for (const t of toks) {
      let s = 0;
      if (e.nTitle.includes(t)) s += 20 + (e.nTitle.startsWith(t) ? 5 : 0);
      if (e.nHead.includes(t)) s += 8;
      if (e.nText.includes(t)) s += 2 + Math.min(5, e.nText.split(t).length - 1);
      if (!s) { ok = false; break; }
      score += s;
    }
    if (!ok) continue;
    let snippet = '';
    if (e.words.length) {
      const i = e.words.findIndex((w) => toks.some((t) => normalizeFa(w).includes(t)));
      if (i >= 0) {
        snippet = e.words.slice(Math.max(0, i - 6), i + 16).map((w) => {
          const hit = toks.some((t) => normalizeFa(w).includes(t));
          return hit ? `<mark>${escHtml(w)}</mark>` : escHtml(w);
        }).join(' ');
      }
    }
    hits.push({ id: e.id, title: e.title, sub: e.sub, chapter: e.chapter, status: e.status, snippet, score });
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, limit);
}

// ---- glossary lookup (lowercase English term or alias -> entry)
export const glossaryMap = new Map<string, GlossaryTerm>();
for (const g of data.glossary) {
  glossaryMap.set(g.term.toLowerCase(), g);
  g.aliases?.forEach((a) => glossaryMap.set(a.toLowerCase(), g));
}
