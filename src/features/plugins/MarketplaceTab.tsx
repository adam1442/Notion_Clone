import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { usePluginStore } from '@/plugins';
import { Button } from '@/ui/Button';
import { Input } from '@/ui/Input';
import { Select } from '@/ui/Select';
import type { CatalogEntry, CatalogPage, CatalogQuery, PluginCatalogSource, Progress, UpdateInfo } from './catalog';
import { IconTile, Spinner } from './parts';
import { Publisher } from './PluginRow';
import { setPluginUpdates, usePluginUi } from './store';
import { S } from './strings';

const PAGE_SIZE = 30;
const SEARCH_DEBOUNCE_MS = 250;

type LoadState = { kind: 'loading' } | { kind: 'ready' } | { kind: 'error'; offline: boolean; message: string };

function describeError(e: unknown): { offline: boolean; message: string } {
  const message = e instanceof Error ? e.message : String(e);
  const offline = (typeof navigator !== 'undefined' && navigator.onLine === false) || (e instanceof Error && (e.name === 'OfflineError' || (e as Error & { code?: string }).code === 'offline'));
  return { offline, message };
}

interface InstallState {
  progress: Progress;
  controller: AbortController;
}

interface ResultRowProps {
  entry: CatalogEntry;
  verified: boolean;
  installed: boolean;
  install?: InstallState;
  error?: string;
  onInstall(entry: CatalogEntry): void;
  onCancel(id: string): void;
}

const ResultRow = memo(function ResultRow({ entry, verified, installed, install, error, onInstall, onCancel }: ResultRowProps) {
  const percent = install?.progress.fraction !== undefined ? Math.round(install.progress.fraction * 100) : undefined;
  return (
    <li className="pm-row pm-result" aria-label={entry.name}>
      {entry.iconUrl ? <img className="pm-icon" src={entry.iconUrl} width={40} height={40} alt="" /> : <IconTile id={entry.id} name={entry.name} size={40} />}
      <div className="pm-row-text">
        <div className="pm-row-line1">
          <span className="pm-name" dir="auto">{entry.name}</span>
          <span className="pm-version">{entry.version}</span>
        </div>
        <div className="pm-row-line2" dir="auto">
          <Publisher name={entry.publisher} verified={verified || entry.verified === true} />
          {error ? <span className="pm-inline-error">{error}</span> : install ? `${install.progress.message ?? S.marketplace.installing}${percent !== undefined ? ` ${percent}%` : ''}` : entry.description}
        </div>
      </div>
      <div className="pm-row-end">
        {install ? (
          <>
            <Spinner />
            <Button size="sm" onClick={() => onCancel(entry.id)}>{S.marketplace.cancel}</Button>
          </>
        ) : installed ? (
          <span className="pm-badge" data-tone="neutral">{S.marketplace.installed}</span>
        ) : (
          <Button size="sm" variant="primary" onClick={() => onInstall(entry)}>{S.marketplace.install}</Button>
        )}
      </div>
    </li>
  );
});

/** Installing logic shared by the Marketplace and Updates tabs. */
export function useCatalogInstall(source: PluginCatalogSource) {
  const [installs, setInstalls] = useState<Record<string, InstallState>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const controllers = useRef(new Map<string, AbortController>());
  const install = useCallback(
    async (id: string, version: string): Promise<void> => {
      const controller = new AbortController();
      controllers.current.set(id, controller);
      setErrors((e) => ({ ...e, [id]: '' }));
      setInstalls((s) => ({ ...s, [id]: { progress: {}, controller } }));
      try {
        await source.install(id, version, (progress) => setInstalls((s) => (s[id] ? { ...s, [id]: { ...s[id], progress } } : s)), controller.signal);
      } catch (e) {
        if (!controller.signal.aborted) setErrors((s) => ({ ...s, [id]: e instanceof Error ? e.message : String(e) }));
      } finally {
        controllers.current.delete(id);
        setInstalls((s) => {
          const { [id]: _done, ...rest } = s;
          return rest;
        });
      }
    },
    [source],
  );
  const cancel = useCallback((id: string) => controllers.current.get(id)?.abort(), []);
  return { installs, errors, install, cancel };
}

export function MarketplaceTab({ source }: { source: PluginCatalogSource }) {
  const [text, setText] = useState('');
  const [debounced, setDebounced] = useState('');
  const [category, setCategory] = useState<string | undefined>();
  const [sort, setSort] = useState<CatalogQuery['sort']>('relevance');
  const [entries, setEntries] = useState<CatalogEntry[]>([]);
  const [categories, setCategories] = useState<NonNullable<CatalogPage['categories']>>([]);
  const [cursor, setCursor] = useState<string | undefined>();
  const [state, setState] = useState<LoadState>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const installedIds = usePluginStore((s) => s.plugins);
  const verified = usePluginUi((s) => s.verifiedPublishers);
  const { installs, errors, install, cancel } = useCatalogInstall(source);
  const sentinel = useRef<HTMLDivElement>(null);
  const loadingMore = useRef(false);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(text), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [text]);

  const fetchPage = useCallback(
    async (next: string | undefined, replace: boolean): Promise<void> => {
      abort.current?.abort();
      const controller = new AbortController();
      abort.current = controller;
      if (replace) setState({ kind: 'loading' });
      try {
        const page = await source.search({ text: debounced, category, sort, cursor: next, pageSize: PAGE_SIZE }, controller.signal);
        if (controller.signal.aborted) return;
        setEntries((old) => (replace ? page.entries : [...old, ...page.entries]));
        setCursor(page.nextCursor);
        if (page.categories) setCategories(page.categories);
        setState({ kind: 'ready' });
      } catch (e) {
        if (controller.signal.aborted) return;
        setState({ kind: 'error', ...describeError(e) });
      } finally {
        loadingMore.current = false;
      }
    },
    [source, debounced, category, sort],
  );

  useEffect(() => {
    void fetchPage(undefined, true);
    return () => abort.current?.abort();
  }, [fetchPage, attempt]);

  const loadMore = useCallback(() => {
    if (!cursor || loadingMore.current) return;
    loadingMore.current = true;
    void fetchPage(cursor, false);
  }, [cursor, fetchPage]);

  // Infinite scroll: load the next page when the sentinel scrolls into view (the button is the keyboard / no-observer path).
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !cursor || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver((hits) => hits.some((h) => h.isIntersecting) && loadMore());
    observer.observe(el);
    return () => observer.disconnect();
  }, [cursor, loadMore, entries.length]);

  const installedSet = new Set(installedIds.map((p) => p.id));

  return (
    <div className="pm-market">
      <aside className="pm-cats" aria-label={S.marketplace.categories}>
        <div className="pm-section-title">{S.marketplace.categories}</div>
        <button type="button" className="pm-cat" aria-pressed={category === undefined} onClick={() => setCategory(undefined)}>{S.marketplace.allCategories}</button>
        {categories.map((c) => (
          <button key={c.name} type="button" className="pm-cat" aria-pressed={category === c.name} onClick={() => setCategory(c.name)}>
            {c.name} <span className="pm-count">{c.count}</span>
          </button>
        ))}
      </aside>
      <section className="pm-results">
        <div className="pm-toolbar pm-market-bar">
          <Input type="search" value={text} placeholder={S.marketplace.search} aria-label={S.marketplace.search} onChange={(e) => setText(e.target.value)} />
          <label className="pm-sort">
            {S.marketplace.sort}
            <Select
              value={sort}
              onChange={(v) => setSort(v as CatalogQuery['sort'])}
              options={[
                { value: 'relevance', label: S.marketplace.sortRelevance },
                { value: 'name', label: S.marketplace.sortName },
                { value: 'updated', label: S.marketplace.sortUpdated },
              ]}
              aria-label={S.marketplace.sort}
            />
          </label>
        </div>
        <div className="pm-results-scroll">
          {state.kind === 'loading' && entries.length === 0 && <div className="pm-empty" role="status"><Spinner /> {S.loading}</div>}
          {state.kind === 'error' && (
            <div className="pm-empty" role="alert">
              <p>{state.offline ? S.marketplace.offline : S.marketplace.error}</p>
              {!state.offline && <p className="pm-sub">{state.message}</p>}
              <Button onClick={() => (entries.length > 0 && cursor ? loadMore() : setAttempt((a) => a + 1))}>{S.actions.retry}</Button>
            </div>
          )}
          {state.kind === 'ready' && entries.length === 0 && <div className="pm-empty" role="status">{S.marketplace.empty}</div>}
          {entries.length > 0 && (
            <ul className="pm-result-list" aria-label="Marketplace results">
              {entries.map((e) => (
                <ResultRow key={e.id} entry={e} verified={verified.has(e.publisher.toLowerCase())} installed={installedSet.has(e.id)} install={installs[e.id]} error={errors[e.id] || undefined} onInstall={(x) => void install(x.id, x.version)} onCancel={cancel} />
              ))}
            </ul>
          )}
          {cursor && state.kind === 'ready' && (
            <div ref={sentinel} className="pm-more">
              <Button onClick={loadMore}>{S.marketplace.loadMore}</Button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

export function UpdatesTab({ source }: { source: PluginCatalogSource }) {
  const [state, setState] = useState<LoadState>({ kind: 'loading' });
  const [list, setList] = useState<UpdateInfo[]>([]);
  const [attempt, setAttempt] = useState(0);
  const { installs, errors, install, cancel } = useCatalogInstall(source);

  useEffect(() => {
    let live = true;
    setState({ kind: 'loading' });
    void (source.installedUpdates?.() ?? Promise.resolve([])).then(
      (updates) => {
        if (!live) return;
        setList(updates);
        setPluginUpdates(updates);
        setState({ kind: 'ready' });
      },
      (e) => live && setState({ kind: 'error', ...describeError(e) }),
    );
    return () => {
      live = false;
    };
  }, [source, attempt]);

  return (
    <div className="pm-updates">
      {state.kind === 'loading' && <div className="pm-empty" role="status"><Spinner /> {S.loading}</div>}
      {state.kind === 'error' && (
        <div className="pm-empty" role="alert">
          <p>{state.offline ? S.marketplace.offline : S.marketplace.error}</p>
          <Button onClick={() => setAttempt((a) => a + 1)}>{S.actions.retry}</Button>
        </div>
      )}
      {state.kind === 'ready' && list.length === 0 && <div className="pm-empty" role="status">{S.marketplace.updatesNone}</div>}
      {state.kind === 'ready' && list.length > 0 && (
        <>
          <div className="pm-section-title">{S.marketplace.updatesAvailable(list.length)}</div>
          <ul className="pm-result-list" aria-label="Available updates">
            {list.map((u) => (
              <li key={u.id} className="pm-row pm-result">
                <IconTile id={u.id} name={u.id.split('.').pop() ?? u.id} size={40} />
                <div className="pm-row-text">
                  <div className="pm-row-line1"><span className="pm-name">{u.id}</span></div>
                  <div className="pm-row-line2">{errors[u.id] ? <span className="pm-inline-error">{errors[u.id]}</span> : `${u.installedVersion} → ${u.latestVersion}`}</div>
                </div>
                <div className="pm-row-end">
                  {installs[u.id] ? (
                    <>
                      <Spinner />
                      <Button size="sm" onClick={() => cancel(u.id)}>{S.marketplace.cancel}</Button>
                    </>
                  ) : (
                    <Button size="sm" variant="primary" onClick={() => void install(u.id, u.latestVersion)}>{S.actions.update}</Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
