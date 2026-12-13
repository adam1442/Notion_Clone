import { describe, expect, it, vi } from 'vitest';
import type { DatabaseMeta } from '../model/database';
import type { Page } from '../model/types';
import { SearchEngine, INDEX_VERSION, type SearchInput } from './engine';
import { countWords, extractDocText, rowPropsText } from './extract';
import { createSearchHandler, SNAPSHOT_DEBOUNCE_MS, type SearchResponse } from './protocol';
import { buildSnippet } from './snippet';

const doc = (...paragraphs: string[]) => ({
  type: 'doc',
  content: paragraphs.map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })),
});

const input = (id: string, title: string, body = '', extra: Partial<SearchInput> = {}): SearchInput => ({
  id,
  title,
  kind: 'page',
  parentId: null,
  icon: null,
  archived: false,
  content: doc(body),
  propsText: '',
  stamp: '1',
  ...extra,
});

describe('extractDocText', () => {
  it('joins blocks with newlines and includes mention labels, image alt and bookmark titles', () => {
    const text = extractDocText({
      type: 'doc',
      content: [
        { type: 'heading', content: [{ type: 'text', text: 'عنوان' }] },
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'see ' },
            { type: 'pageMention', attrs: { pageId: 'x', label: 'Other page' } },
            { type: 'hardBreak' },
            { type: 'text', text: 'after' },
          ],
        },
        { type: 'image', attrs: { alt: 'a cat', caption: 'sleeping' } },
        { type: 'bookmark', attrs: { title: 'Docs', url: 'https://x.dev' } },
      ],
    });
    expect(text).toContain('عنوان\n');
    expect(text).toContain('see Other page\nafter');
    expect(text).toContain('a cat');
    expect(text).toContain('sleeping');
    expect(text).toContain('Docs');
  });

  it('tolerates garbage and honours the size cap', () => {
    expect(extractDocText(null)).toBe('');
    expect(extractDocText('x')).toBe('');
    expect(extractDocText(doc('x'.repeat(500)), 100).length).toBeLessThanOrEqual(100);
  });
});

describe('countWords', () => {
  it('counts Persian, Latin and number words', () => {
    expect(countWords('سلام دنیا')).toBe(2);
    expect(countWords("Hello, world! it's 2024")).toBe(4);
    expect(countWords('')).toBe(0);
    expect(countWords('می‌روم خانه')).toBe(2);
  });
});

describe('rowPropsText', () => {
  const meta: DatabaseMeta = {
    pageId: 'db',
    views: [],
    properties: [
      { id: 't', name: 'Name', type: 'title' },
      { id: 's', name: 'Status', type: 'status', options: [{ id: 'o1', name: 'در حال انجام', color: 'blue' }] },
      { id: 'm', name: 'Tags', type: 'multiSelect', options: [{ id: 'o2', name: 'urgent', color: 'red' }] },
      { id: 'n', name: 'N', type: 'number' },
      { id: 'd', name: 'D', type: 'date' },
      { id: 'c', name: 'C', type: 'checkbox' },
      { id: 'x', name: 'X', type: 'text' },
    ],
  };
  it('renders option names and values, skipping checkboxes and the title', () => {
    const row = {
      title: 'ignored',
      props: { s: 'o1', m: ['o2'], n: 42, d: { start: '2024-01-01', end: '2024-01-02' }, c: true, x: 'note' },
    } as unknown as Page;
    const text = rowPropsText(row, meta);
    expect(text).toBe('در حال انجام urgent 42 2024-01-01 2024-01-02 note');
    expect(rowPropsText(row, undefined)).toBe('');
  });
});

describe('SearchEngine', () => {
  const build = (): SearchEngine => {
    const engine = new SearchEngine();
    engine.upsert(input('1', 'برنامه هفتگی', 'جلسه با علي درباره پروژه ۱۴۰۳'));
    engine.upsert(input('2', 'Reading list', 'The quick brown fox'));
    engine.upsert(input('3', 'Meeting notes', 'agenda and decisions'));
    return engine;
  };

  it('finds across yeh/kaf/digit variants and by body text', () => {
    const engine = build();
    expect(engine.search('علی').map((h) => h.id)).toEqual(['1']);
    expect(engine.search('1403').map((h) => h.id)).toEqual(['1']);
    expect(engine.search('۱۴۰۳').map((h) => h.id)).toEqual(['1']);
    expect(engine.search('quick fox').map((h) => h.id)).toEqual(['2']);
  });

  it('supports prefixes and ranks title matches first', () => {
    const engine = build();
    engine.upsert(input('4', 'Other', 'meeting at noon'));
    const ids = engine.search('meet').map((h) => h.id);
    expect(ids[0]).toBe('3');
    expect(ids).toContain('4');
  });

  it('tolerates a typo in long words and falls back to OR', () => {
    const engine = build();
    expect(engine.search('decisons').map((h) => h.id)).toEqual(['3']);
    expect(engine.search('decisions zzzz').map((h) => h.id)).toEqual(['3']);
  });

  it('reports matched terms for highlighting', () => {
    expect(build().search('علي')[0]?.terms).toContain('علی');
  });

  it('excludes archived pages and supports update and remove', () => {
    const engine = build();
    engine.upsert(input('3', 'Meeting notes', 'agenda', { archived: true, stamp: '2' }));
    expect(engine.search('meeting')).toEqual([]);
    engine.upsert(input('3', 'Meeting notes', 'agenda', { stamp: '3' }));
    expect(engine.search('meeting')).toHaveLength(1);
    engine.upsert(input('3', 'Renamed', 'agenda', { stamp: '4' }));
    expect(engine.search('meeting')).toEqual([]);
    engine.remove('3');
    engine.remove('does-not-exist');
    expect(engine.search('renamed')).toEqual([]);
    expect(engine.size).toBe(2);
  });

  it('returns nothing for punctuation-only queries', () => {
    expect(build().search('  ، ')).toEqual([]);
  });

  it('round-trips through a snapshot and rejects mismatched versions', () => {
    const engine = build();
    const snapshot = engine.snapshot();
    const copy = new SearchEngine();
    expect(copy.restore(snapshot)).toBe(true);
    expect(copy.search('quick').map((h) => h.id)).toEqual(['2']);
    expect(copy.stampsObject()).toEqual(engine.stampsObject());
    const other = new SearchEngine();
    expect(other.restore({ ...snapshot, version: INDEX_VERSION + 1 })).toBe(false);
    expect(other.restore({ ...snapshot, index: '{not json' })).toBe(false);
    expect(other.size).toBe(0);
    other.vacuum();
    other.clear();
  });

  it('indexes database rows through their property text', () => {
    const engine = new SearchEngine();
    engine.upsert(input('r1', 'Task', '', { propsText: 'urgent backend', parentId: 'db', kind: 'page' }));
    const hit = engine.search('backend')[0];
    expect(hit?.parentId).toBe('db');
  });
});

describe('buildSnippet', () => {
  const text = 'یک متن بلند درباره علي و پروژه که باید در میانه آن پیدا شود و کلمات بسیار دیگری هم دارد';
  it('highlights words that match after normalisation', () => {
    const parts = buildSnippet(text, ['علی'], 3);
    expect(parts).not.toBeNull();
    expect(parts?.some((p) => p.hit && p.text.includes('علي'))).toBe(true);
    expect(parts?.[0]?.text.startsWith('…')).toBe(true);
    expect(parts?.map((p) => p.text).join('')).toContain('…');
  });
  it('returns null without matches or terms', () => {
    expect(buildSnippet(text, ['zzz'])).toBeNull();
    expect(buildSnippet(text, [])).toBeNull();
  });
  it('does not add ellipses for short texts', () => {
    const parts = buildSnippet('hello world', ['world']);
    expect(parts?.map((p) => p.text).join('')).toBe('hello world');
  });
});

describe('createSearchHandler', () => {
  it('loads, syncs, searches and debounces snapshots', () => {
    const out: SearchResponse[] = [];
    const timers: { fn: () => void; ms: number }[] = [];
    const handler = createSearchHandler((m) => out.push(m), {
      set: (fn, ms) => {
        const t = { fn, ms };
        timers.push(t);
        return t;
      },
      clear: (handle) => {
        const i = timers.indexOf(handle as { fn: () => void; ms: number });
        if (i >= 0) timers.splice(i, 1);
      },
    });
    handler({ type: 'load', snapshot: null });
    expect(out[0]).toEqual({ type: 'ready', stamps: {} });

    handler({ type: 'sync', upserts: [input('a', 'Alpha', 'first')], removes: [] });
    handler({ type: 'sync', upserts: [input('b', 'Beta', 'second')], removes: ['a'] });
    expect(timers).toHaveLength(1);
    expect(timers[0]?.ms).toBe(SNAPSHOT_DEBOUNCE_MS);

    handler({ type: 'search', rid: 7, query: 'beta', limit: 5 });
    const results = out.find((m) => m.type === 'results');
    expect(results).toMatchObject({ rid: 7 });
    expect(results?.type === 'results' && results.hits.map((h) => h.id)).toEqual(['b']);

    timers[0]?.fn();
    const snap = out.find((m) => m.type === 'snapshot');
    expect(snap?.type === 'snapshot' && Object.keys(snap.snapshot.stamps)).toEqual(['b']);

    // A later `load` with that snapshot restores the same index.
    const second: SearchResponse[] = [];
    const again = createSearchHandler((m) => second.push(m));
    if (snap?.type === 'snapshot') again({ type: 'load', snapshot: snap.snapshot });
    expect(second[0]).toEqual({ type: 'ready', stamps: { b: '1' } });
  });

  it('uses real timers by default', () => {
    vi.useFakeTimers();
    const out: SearchResponse[] = [];
    const handler = createSearchHandler((m) => out.push(m));
    handler({ type: 'sync', upserts: [input('a', 'A')], removes: [] });
    handler({ type: 'sync', upserts: [input('b', 'B')], removes: [] });
    vi.advanceTimersByTime(SNAPSHOT_DEBOUNCE_MS + 1);
    expect(out.filter((m) => m.type === 'snapshot')).toHaveLength(1);
    vi.useRealTimers();
  });
});
