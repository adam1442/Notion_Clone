import { toDisposable } from '@/core/disposable';
import { track } from '@/core/registrationScope';
import type { Disposable } from '@/platform/types';
import { create } from 'zustand';
import type { SeTab } from './popupStore';
import { actionsProvider } from './providers/actionsProvider';
import { filesProvider } from './providers/filesProvider';
import { classesProvider, symbolsProvider } from './providers/symbolProviders';
import { textProvider } from './providers/textProvider';
import type { SearchOptions, SearchProvider, SearchResult } from './types';

export const PROVIDERS: Record<string, SearchProvider> = { classes: classesProvider, files: filesProvider, symbols: symbolsProvider, actions: actionsProvider, text: textProvider };
/** Mutable so features can add providers (bookmarks) to the All tab. */
export const ALL_ORDER: string[] = ['classes', 'files', 'symbols', 'actions', 'text'];

/**
 * Adds a Search Everywhere provider in front of the plain-text one (what bookmarks and scratch files did by hand).
 * Disposing removes it again; a provider that is already registered is left alone (idempotent).
 */
export function registerSearchProvider(id: string, provider: SearchProvider): Disposable {
  if (ALL_ORDER.includes(id)) return { dispose() {} };
  PROVIDERS[id] = provider;
  ALL_ORDER.splice(Math.max(0, ALL_ORDER.indexOf('text')), 0, id);
  return track(
    toDisposable(() => {
      delete PROVIDERS[id];
      const i = ALL_ORDER.indexOf(id);
      if (i >= 0) ALL_ORDER.splice(i, 1);
    }),
  );
}
const ALL_CAP = 6;
export const DEBOUNCE_MS = 60;

export interface RunMetrics { query: string; tab: SeTab; firstMs: number | null; totalMs: number | null; counts: Record<string, number>; at: number }
/** Dev-panel feed (#/dev/search). */
export const useSearchMetrics = create<{ runs: RunMetrics[]; push(m: RunMetrics): void }>((set) => ({ runs: [], push: (m) => set((s) => ({ runs: [m, ...s.runs].slice(0, 30) })) }));

export interface SessionState { results: SearchResult[]; busy: boolean; metrics: RunMetrics | null }

/** One Search Everywhere session: debounce (60 ms), cancel on query change, progressive merge of provider batches. */
export class SearchSession {
  private ctl: AbortController | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private raf: ReturnType<typeof setTimeout> | null = null;
  private readonly parts = new Map<string, SearchResult[]>();
  private metrics: RunMetrics | null = null;
  private busy = false;
  private tab: SeTab = 'all';
  private t0 = 0;
  readonly sessionCtl = new AbortController();

  constructor(private readonly onUpdate: (s: SessionState) => void, private readonly includeNonProject: () => boolean) {}

  run(query: string, tab: SeTab, immediate = false): void {
    this.tab = tab;
    if (this.timer) clearTimeout(this.timer);
    this.ctl?.abort();
    const go = (): void => void this.start(query, tab);
    if (immediate || query.trim() === '') go();
    else this.timer = setTimeout(go, DEBOUNCE_MS);
  }

  private compose(): SearchResult[] {
    if (this.tab !== 'all') return this.parts.get(this.tab) ?? [];
    return ALL_ORDER.flatMap((id) => (this.parts.get(id) ?? []).slice(0, ALL_CAP));
  }

  private emit(): void {
    if (this.raf) return;
    this.raf = setTimeout(() => {
      this.raf = null;
      this.onUpdate({ results: this.compose(), busy: this.busy, metrics: this.metrics });
    }, 16);
  }

  private async start(query: string, tab: SeTab): Promise<void> {
    const ctl = new AbortController();
    this.ctl = ctl;
    this.parts.clear();
    this.busy = true;
    this.t0 = performance.now();
    const m: RunMetrics = { query, tab, firstMs: null, totalMs: null, counts: {}, at: Date.now() };
    this.metrics = m;
    const ids: string[] = tab === 'all' ? [...ALL_ORDER] : [tab];
    const opts: SearchOptions = { includeNonProject: this.includeNonProject(), session: this.sessionCtl.signal };
    this.onUpdate({ results: [], busy: true, metrics: m });
    await Promise.all(
      ids.map(async (id) => {
        if (id === 'text' && tab === 'all' && query.trim().length < 3) return;
        try {
          await PROVIDERS[id].search(query, ctl.signal, (r) => {
            if (ctl.signal.aborted) return;
            this.parts.set(id, r);
            m.counts[id] = r.length;
            if (m.firstMs === null && r.length > 0) m.firstMs = performance.now() - this.t0;
            this.emit();
          }, opts);
        } catch (e) {
          if (!ctl.signal.aborted) console.warn(`[search] provider ${id} failed`, e);
        }
      }),
    );
    if (ctl.signal.aborted) return;
    this.busy = false;
    m.totalMs = performance.now() - this.t0;
    useSearchMetrics.getState().push({ ...m, counts: { ...m.counts } });
    if (this.raf) clearTimeout(this.raf);
    this.raf = null;
    this.onUpdate({ results: this.compose(), busy: false, metrics: m });
  }

  dispose(): void {
    if (this.timer) clearTimeout(this.timer);
    if (this.raf) clearTimeout(this.raf);
    this.ctl?.abort();
    this.sessionCtl.abort();
  }
}
