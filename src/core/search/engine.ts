import MiniSearch, { type Options, type SearchResult } from 'minisearch';
import { extractDocText } from './extract';
import { normalizeText, tokenize } from './normalize';

/**
 * Why MiniSearch (and not FlexSearch): it is ~6 KB gzipped, has first-class prefix + fuzzy search,
 * per-field boosting, an `AND` -> `OR` combination switch, safe JSON (de)serialisation of the index
 * (needed to persist it and keep cold start fast) and incremental add/discard. FlexSearch is faster
 * on multi-million-document corpora, which is far beyond a personal workspace (2,000 pages here).
 */

/** Bump when tokenisation or fields change: a persisted index with another version is rebuilt. */
export const INDEX_VERSION = 1;

/** What the main thread sends per page (the worker extracts the body text itself, off the UI thread). */
export interface SearchInput {
  id: string;
  title: string;
  kind: 'page' | 'database';
  /** Parent database id when the page is a row (shown as context in the palette). */
  parentId: string | null;
  icon: string | null;
  archived: boolean;
  content: unknown;
  propsText: string;
  /** Changes whenever the page changed; compared on start-up to find stale entries. */
  stamp: string;
}

export interface SearchHit {
  id: string;
  score: number;
  /** Normalised terms that matched (used to highlight snippets). */
  terms: string[];
  title: string;
  kind: 'page' | 'database';
  icon: string | null;
  parentId: string | null;
}

export interface IndexSnapshot {
  version: number;
  stamps: Record<string, string>;
  /** `JSON.stringify(MiniSearch)`. Kept as a string so it is stored and posted without re-walking it. */
  index: string;
}

interface IndexedDoc {
  id: string;
  title: string;
  body: string;
  props: string;
  kind: 'page' | 'database';
  icon: string | null;
  parentId: string | null;
  archived: boolean;
}

const OPTIONS: Options<IndexedDoc> = {
  fields: ['title', 'body', 'props'],
  storeFields: ['title', 'kind', 'icon', 'parentId', 'archived'],
  tokenize,
  // `tokenize` already normalises; the default `processTerm` would lower-case a second time.
  processTerm: (term: string): string => term,
  searchOptions: {
    boost: { title: 4, props: 1.5 },
    prefix: true,
    fuzzy: (term: string): number | false => (term.length > 4 ? 0.15 : false),
  },
};

export class SearchEngine {
  private mini = new MiniSearch<IndexedDoc>(OPTIONS);
  private stamps = new Map<string, string>();

  get size(): number {
    return this.stamps.size;
  }

  stampsObject(): Record<string, string> {
    return Object.fromEntries(this.stamps);
  }

  upsert(input: SearchInput): void {
    if (this.stamps.has(input.id)) this.mini.discard(input.id);
    this.mini.add({
      id: input.id,
      title: input.title,
      body: extractDocText(input.content),
      props: input.propsText,
      kind: input.kind,
      icon: input.icon,
      parentId: input.parentId,
      archived: input.archived,
    });
    this.stamps.set(input.id, input.stamp);
  }

  remove(id: string): void {
    if (!this.stamps.has(id)) return;
    this.mini.discard(id);
    this.stamps.delete(id);
  }

  /** Re-claims memory taken by discarded documents (MiniSearch only tombstones them). */
  vacuum(): void {
    void this.mini.vacuum();
  }

  clear(): void {
    this.mini = new MiniSearch<IndexedDoc>(OPTIONS);
    this.stamps.clear();
  }

  snapshot(): IndexSnapshot {
    return {
      version: INDEX_VERSION,
      stamps: this.stampsObject(),
      index: JSON.stringify(this.mini),
    };
  }

  /** Returns false (and leaves the engine empty) when the snapshot is unusable: the caller rebuilds. */
  restore(snapshot: IndexSnapshot): boolean {
    if (snapshot.version !== INDEX_VERSION) return false;
    try {
      this.mini = MiniSearch.loadJSON<IndexedDoc>(snapshot.index, OPTIONS);
      this.stamps = new Map(Object.entries(snapshot.stamps));
      return true;
    } catch {
      this.clear();
      return false;
    }
  }

  search(query: string, limit = 30): SearchHit[] {
    if (tokenize(query).length === 0) return [];
    const filter = (result: SearchResult): boolean => result['archived'] !== true;
    let results = this.mini.search(query, { filter, combineWith: 'AND' });
    // Nothing matches every word: fall back to "any word" so a typo in one word still finds something.
    if (results.length === 0) results = this.mini.search(query, { filter, combineWith: 'OR' });
    return results.slice(0, limit).map((result) => ({
      id: String(result.id),
      score: result.score,
      terms: [...new Set(result.queryTerms.map(normalizeText))],
      title: String(result['title'] ?? ''),
      kind: result['kind'] === 'database' ? 'database' : 'page',
      icon: typeof result['icon'] === 'string' ? result['icon'] : null,
      parentId: typeof result['parentId'] === 'string' ? result['parentId'] : null,
    }));
  }
}
