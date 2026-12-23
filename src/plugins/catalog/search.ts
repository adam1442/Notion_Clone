/**
 * Marketplace search: pure TypeScript, no DOM, no network.
 *
 * Pipeline: normalise (NFKC, Arabic→Persian letters, strip tatweel/ZWNJ/diacritics, Eastern digits → ASCII) →
 * inverted index over a de-duplicated vocabulary → per-token best match (exact > prefix > typo) weighted by field →
 * AND semantics with fallback to OR → sort → page. Scanning the vocabulary instead of every entry keeps 5 000 entries
 * well below the 15 ms budget (see search.test.ts).
 */
import type { RegistryPlugin } from './registry';

/* ------------------------------------------------------------------------------------------ normalisation */

const LETTER_MAP: Record<string, string> = {
  'ي': 'ی', // Arabic yeh → Persian yeh
  'ى': 'ی', // alef maksura
  'ئ': 'ئ',
  'ك': 'ک', // Arabic kaf → Persian keheh
  'ة': 'ه', // teh marbuta → heh
  'ۀ': 'ه',
};
const STRIPPED = /[\u0640\u200c\u200d\u200e\u200f\u064b-\u065f\u0670\u06d6-\u06ed]/;

/** Lower-cases and folds ONE code point; returns '' for characters that must disappear. */
function foldChar(ch: string): string {
  if (STRIPPED.test(ch)) return '';
  const code = ch.codePointAt(0)!;
  if (code >= 0x06f0 && code <= 0x06f9) return String(code - 0x06f0); // Persian digits
  if (code >= 0x0660 && code <= 0x0669) return String(code - 0x0660); // Arabic-Indic digits
  const nfkc = ch.normalize('NFKC');
  let out = '';
  for (const c of nfkc) {
    if (STRIPPED.test(c)) continue;
    const cc = c.codePointAt(0)!;
    if (cc >= 0x06f0 && cc <= 0x06f9) out += String(cc - 0x06f0);
    else if (cc >= 0x0660 && cc <= 0x0669) out += String(cc - 0x0660);
    else out += LETTER_MAP[c] ?? c.toLowerCase();
  }
  return out;
}

export interface Normalized {
  text: string;
  /** For every UTF-16 unit of `text`, the index of the originating unit in the source (for highlighting). */
  map: number[];
}

export function normalizeWithMap(source: string): Normalized {
  let text = '';
  const map: number[] = [];
  let i = 0;
  for (const ch of source) {
    const folded = foldChar(ch);
    for (let k = 0; k < folded.length; k++) map.push(i);
    text += folded;
    i += ch.length;
  }
  return { text, map };
}

export function normalizeText(source: string): string {
  return normalizeWithMap(source).text;
}

const SEPARATORS = /[^\p{L}\p{N}]+/u;

export function tokenize(source: string): string[] {
  return normalizeText(source)
    .split(SEPARATORS)
    .filter((t) => t.length > 0);
}

/* ------------------------------------------------------------------------------------------ typo tolerance */

/** Optimal-string-alignment (Damerau–Levenshtein) distance with an early exit above `max`. */
export function damerauLevenshtein(a: string, b: string, max: number): number {
  if (a === b) return 0;
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > max) return max + 1;
  let prev2: number[] = new Array<number>(lb + 1).fill(0);
  let prev: number[] = Array.from({ length: lb + 1 }, (_, j) => j);
  for (let i = 1; i <= la; i++) {
    const cur: number[] = [i];
    let rowMin = i;
    for (let j = 1; j <= lb; j++) {
      const cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
      let v = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + cost);
      if (i > 1 && j > 1 && a.charCodeAt(i - 1) === b.charCodeAt(j - 2) && a.charCodeAt(i - 2) === b.charCodeAt(j - 1)) {
        v = Math.min(v, prev2[j - 2]! + 1);
      }
      cur.push(v);
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    prev2 = prev;
    prev = cur;
  }
  return prev[lb]!;
}

/** ≤ 1 typo for tokens of ≥ 5 characters, ≤ 2 for ≥ 9, none for shorter ones. */
export const typoBudget = (length: number): number => (length >= 9 ? 2 : length >= 5 ? 1 : 0);

/* ------------------------------------------------------------------------------------------ query language */

export interface MarketplaceFilters {
  categories: string[];
  publishers: string[];
  kinds: string[];
  installed?: boolean;
  updates?: boolean;
  sort?: 'relevance' | 'name' | 'updated';
}

export interface ParsedQuery {
  text: string;
  filters: MarketplaceFilters;
  /** Unknown `@something` words are kept as text so the user sees why nothing matches. */
  unknown: string[];
}

const FILTER_RE = /@([a-z]+)(?::("([^"]*)"|\S*))?/gi;

/** `@category:Languages @publisher:"Kekenik Samples" @kind:code @installed @updates @sort:name hello` */
export function parseMarketplaceQuery(input: string): ParsedQuery {
  const filters: MarketplaceFilters = { categories: [], publishers: [], kinds: [] };
  const unknown: string[] = [];
  const text = input
    .replace(FILTER_RE, (whole, rawName: string, rawValue: string | undefined, quoted: string | undefined) => {
      const name = rawName.toLowerCase();
      const value = (quoted ?? rawValue ?? '').trim();
      switch (name) {
        case 'category':
          if (value) filters.categories.push(value);
          return ' ';
        case 'publisher':
          if (value) filters.publishers.push(value);
          return ' ';
        case 'kind':
          if (value) filters.kinds.push(value.toLowerCase());
          return ' ';
        case 'installed':
          filters.installed = true;
          return ' ';
        case 'updates':
        case 'update':
          filters.updates = true;
          return ' ';
        case 'sort':
          if (value === 'name' || value === 'updated' || value === 'relevance') filters.sort = value;
          else if (value === 'recent') filters.sort = 'updated';
          return ' ';
        default:
          unknown.push(whole);
          return whole;
      }
    })
    .replace(/\s+/g, ' ')
    .trim();
  return { text, filters, unknown };
}

/* ------------------------------------------------------------------------------------------ index */

// Field order = bit position inside a posting.
const enum Field {
  Id,
  Name,
  Keywords,
  Categories,
  Description,
  Publisher,
}
const FIELD_WEIGHT = [10, 8, 5, 4, 2, 3] as const;

interface Doc {
  plugin: RegistryPlugin;
  idNorm: string;
  nameNorm: string;
  publisherNorm: string;
  categoriesNorm: string[];
  kinds: string[];
  updatedAt: number;
}

export interface SearchIndex {
  docs: Doc[];
  /** Distinct normalised tokens. */
  vocab: string[];
  /** token → `docIndex * 8 + field` (packed). */
  postings: Map<string, number[]>;
}

export function buildSearchIndex(plugins: readonly RegistryPlugin[]): SearchIndex {
  const docs: Doc[] = [];
  const postings = new Map<string, number[]>();
  const add = (token: string, doc: number, field: Field): void => {
    const key = doc * 8 + field;
    const list = postings.get(token);
    if (!list) postings.set(token, [key]);
    else if (list[list.length - 1] !== key) list.push(key);
  };
  plugins.forEach((plugin, i) => {
    const newest = plugin.versions.reduce((m, v) => Math.max(m, v.publishedAt), 0);
    docs.push({
      plugin,
      idNorm: normalizeText(plugin.id),
      nameNorm: normalizeText(plugin.displayName),
      publisherNorm: normalizeText(plugin.publisher.name),
      categoriesNorm: plugin.categories.map(normalizeText),
      kinds: Array.from(new Set(plugin.versions.map((v) => v.kind))),
      updatedAt: newest,
    });
    for (const t of tokenize(plugin.id)) add(t, i, Field.Id);
    for (const t of tokenize(plugin.displayName)) add(t, i, Field.Name);
    for (const k of plugin.keywords) for (const t of tokenize(k)) add(t, i, Field.Keywords);
    for (const c of plugin.categories) for (const t of tokenize(c)) add(t, i, Field.Categories);
    for (const t of tokenize(plugin.description)) add(t, i, Field.Description);
    for (const t of tokenize(plugin.publisher.name)) add(t, i, Field.Publisher);
  });
  return { docs, vocab: Array.from(postings.keys()), postings };
}

/* ------------------------------------------------------------------------------------------ searching */

export interface SearchContext {
  installed?: ReadonlySet<string>;
  updates?: ReadonlySet<string>;
}

export interface SearchOptions {
  sort?: 'relevance' | 'name' | 'updated';
  offset?: number;
  limit?: number;
  context?: SearchContext;
}

export interface Hit {
  plugin: RegistryPlugin;
  score: number;
  /** [start, end) ranges in `plugin.displayName` (original string) to highlight. */
  nameRanges: [number, number][];
}

export interface SearchResult {
  hits: Hit[];
  total: number;
  /** AND found nothing, so the hits match ANY of the words. */
  usedOr: boolean;
  /** Counts per category over the filtered-but-unranked set (for the sidebar). */
  categories: { name: string; count: number }[];
  parsed: ParsedQuery;
}

const QUALITY_EXACT = 1;
const QUALITY_PREFIX = 0.8;
const QUALITY_TYPO = 0.5;

function passesFilters(doc: Doc, f: MarketplaceFilters, ctx: SearchContext): boolean {
  if (f.installed && !ctx.installed?.has(doc.plugin.id)) return false;
  if (f.updates && !ctx.updates?.has(doc.plugin.id)) return false;
  if (f.categories.length && !f.categories.every((c) => doc.categoriesNorm.includes(normalizeText(c)))) return false;
  if (f.publishers.length && !f.publishers.every((p) => doc.publisherNorm.includes(normalizeText(p)))) return false;
  if (f.kinds.length && !f.kinds.every((k) => doc.kinds.includes(k))) return false;
  return true;
}

/** Best quality with which `term` satisfies the query `token` (0 = no match). */
function termQuality(token: string, term: string): number {
  if (term === token) return QUALITY_EXACT;
  if (token.length >= 2 && term.startsWith(token)) return QUALITY_PREFIX;
  const budget = typoBudget(token.length);
  if (budget > 0 && Math.abs(term.length - token.length) <= budget && damerauLevenshtein(token, term, budget) <= budget) return QUALITY_TYPO;
  return 0;
}

export function searchPlugins(index: SearchIndex, query: string | ParsedQuery, options: SearchOptions = {}): SearchResult {
  const parsed = typeof query === 'string' ? parseMarketplaceQuery(query) : query;
  const ctx = options.context ?? {};
  const eligible: number[] = [];
  index.docs.forEach((doc, i) => {
    if (passesFilters(doc, parsed.filters, ctx)) eligible.push(i);
  });
  const categoryCounts = new Map<string, number>();
  for (const i of eligible) for (const c of index.docs[i]!.plugin.categories) categoryCounts.set(c, (categoryCounts.get(c) ?? 0) + 1);
  const categories = Array.from(categoryCounts, ([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  const tokens = Array.from(new Set(tokenize(parsed.text)));
  const sort = options.sort ?? parsed.filters.sort ?? (tokens.length ? 'relevance' : 'name');
  let ranked: { doc: number; score: number }[];
  let usedOr = false;
  if (tokens.length === 0) {
    ranked = eligible.map((doc) => ({ doc, score: 0 }));
  } else {
    const perToken = tokens.map((token) => scoreToken(index, token));
    const allowed = new Set(eligible);
    const and: { doc: number; score: number }[] = [];
    const or: { doc: number; score: number }[] = [];
    const fullQuery = normalizeText(parsed.text);
    for (const doc of allowed) {
      let total = 0;
      let matched = 0;
      for (const scores of perToken) {
        const s = scores.get(doc);
        if (s) {
          total += s;
          matched++;
        }
      }
      if (matched === 0) continue;
      const d = index.docs[doc]!;
      if (d.idNorm === fullQuery) total += 100;
      else if (d.nameNorm.startsWith(fullQuery)) total += 5;
      (matched === tokens.length ? and : or).push({ doc, score: total });
    }
    if (and.length > 0 || tokens.length === 1) ranked = and;
    else {
      ranked = or;
      usedOr = or.length > 0;
    }
  }
  const byName = (a: number, b: number): number => index.docs[a]!.plugin.displayName.localeCompare(index.docs[b]!.plugin.displayName);
  ranked.sort((a, b) => {
    if (sort === 'name') return byName(a.doc, b.doc);
    if (sort === 'updated') return index.docs[b.doc]!.updatedAt - index.docs[a.doc]!.updatedAt || byName(a.doc, b.doc);
    return b.score - a.score || byName(a.doc, b.doc);
  });
  const offset = Math.max(0, options.offset ?? 0);
  const limit = Math.max(1, options.limit ?? 30);
  const hits = ranked.slice(offset, offset + limit).map(({ doc, score }): Hit => {
    const plugin = index.docs[doc]!.plugin;
    return { plugin, score, nameRanges: highlightRanges(plugin.displayName, tokens) };
  });
  return { hits, total: ranked.length, usedOr, categories, parsed };
}

/** doc → best weighted score for one query token. */
function scoreToken(index: SearchIndex, token: string): Map<number, number> {
  const best = new Map<number, number>();
  for (const term of index.vocab) {
    const quality = termQuality(token, term);
    if (quality === 0) continue;
    for (const packed of index.postings.get(term)!) {
      const doc = packed >> 3;
      const score = FIELD_WEIGHT[packed & 7]! * quality;
      if (score > (best.get(doc) ?? 0)) best.set(doc, score);
    }
  }
  return best;
}

/** Ranges of `text` (original offsets) where a token matches as prefix/substring of a word. Persian/ZWNJ safe. */
export function highlightRanges(text: string, tokens: readonly string[]): [number, number][] {
  if (tokens.length === 0) return [];
  const { text: norm, map } = normalizeWithMap(text);
  const out: [number, number][] = [];
  for (const token of tokens) {
    let from = 0;
    for (;;) {
      const at = norm.indexOf(token, from);
      if (at < 0) break;
      const start = map[at]!;
      const lastUnit = map[at + token.length - 1]!;
      // Extend over the whole source code point (surrogate pairs) of the last matched unit.
      const cp = text.codePointAt(lastUnit);
      out.push([start, lastUnit + (cp !== undefined && cp > 0xffff ? 2 : 1)]);
      from = at + token.length;
    }
  }
  out.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const r of out) {
    const last = merged[merged.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else merged.push([r[0], r[1]]);
  }
  return merged;
}
