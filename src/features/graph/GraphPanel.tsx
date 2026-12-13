import { Network, Pause, Play, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useMatch, useNavigate } from 'react-router-dom';
import { buildGraph, filterGraph, localGraph, type GraphNodeType } from '@/core/graph/graph';
import type { ID } from '@/core/model/types';
import { normalizeText } from '@/core/search/normalize';
import { useT } from '@/i18n/useT';
import { useDatabaseStore } from '@/store/databaseStore';
import { useLinkStore } from '@/store/linkStore';
import { useUiStore } from '@/store/uiStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { IconButton } from '@/ui/IconButton';
import { SegmentedControl } from '@/ui/SegmentedControl';
import { usePrefersReducedMotion } from '@/features/database/board/usePrefersReducedMotion';
import type { MessageKey } from '@/i18n';
import { ConnectionsList } from './ConnectionsList';
import { GraphCanvas } from './GraphCanvas';
import styles from './graph.module.css';

const TYPES: readonly GraphNodeType[] = ['page', 'database', 'row'];
type Scope = 'workspace' | 'local';
type Display = 'canvas' | 'list';

/**
 * Right-hand side panel with the workspace graph or the local graph (current page, depth 1-3).
 * The canvas is aria-hidden; a visible toggle switches to the Connections list, which presents the
 * same filtered data as nested buttons. With reduced motion the layout is computed once (static) and
 * the pause control is hidden because nothing moves.
 */
export default function GraphPanel() {
  const t = useT();
  const navigate = useNavigate();
  const reduced = usePrefersReducedMotion();
  const close = useUiStore((s) => s.setGraphOpen);
  const pages = useWorkspaceStore((s) => s.pages);
  const metas = useDatabaseStore((s) => s.metas);
  const outgoing = useLinkStore((s) => s.outgoing);
  const currentId = useMatch('/p/:id')?.params['id'] ?? null;
  const headingRef = useRef<HTMLHeadingElement>(null);
  const opener = useRef<Element | null>(document.activeElement);

  const [scope, setScope] = useState<Scope>(currentId ? 'local' : 'workspace');
  const [depth, setDepth] = useState(1);
  const [types, setTypes] = useState<ReadonlySet<GraphNodeType>>(new Set(TYPES));
  const [tag, setTag] = useState<string | null>(null);
  const [display, setDisplay] = useState<Display>('canvas');
  const [paused, setPaused] = useState(false);
  const [query, setQuery] = useState('');
  const [focus, setFocus] = useState<{ id: ID | null; tick: number }>({ id: null, tick: 0 });

  useEffect(() => {
    headingRef.current?.focus();
    const from = opener.current;
    return () => {
      if (from instanceof HTMLElement) from.focus();
    };
  }, []);

  const full = useMemo(() => buildGraph({ pages, metas, outgoing }), [pages, metas, outgoing]);
  const tags = useMemo(() => [...new Set(full.nodes.flatMap((n) => n.tags))].sort((a, b) => a.localeCompare(b)), [full]);
  const center = scope === 'local' && currentId && pages[currentId] ? currentId : null;
  const shown = useMemo(() => {
    const base = center ? localGraph(full, center, depth) : full;
    return filterGraph(base, { types, tag }, center ?? undefined);
  }, [full, center, depth, types, tag]);

  const needle = normalizeText(query.trim());
  const matches = useMemo(
    () => (needle === '' ? [] : shown.nodes.filter((n) => normalizeText(n.title).includes(needle)).slice(0, 6)),
    [shown.nodes, needle],
  );
  const open = (id: ID): void => {
    navigate(`/p/${id}`);
  };

  return (
    // The aside only closes on Escape bubbled from the controls inside it.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <aside
      className={styles['panel']}
      aria-label={t('graph.panel')}
      data-print-hide
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          close(false);
        }
      }}
    >
      <header className={styles['header']}>
        <h2 ref={headingRef} tabIndex={-1} className={styles['title']}>
          <Network size={16} aria-hidden="true" />
          {t('graph.title')}
        </h2>
        <IconButton label={t('graph.close')} size="sm" onClick={() => close(false)}>
          <X size={16} aria-hidden="true" />
        </IconButton>
      </header>

      <div className={styles['controls']}>
        <SegmentedControl<Scope>
          label={t('graph.scope')}
          value={center ? 'local' : scope === 'local' && !currentId ? 'workspace' : scope}
          onValueChange={setScope}
          options={[
            { value: 'workspace', label: t('graph.scope.workspace') },
            { value: 'local', label: t('graph.scope.local') },
          ]}
        />
        {scope === 'local' && currentId ? (
          <label className={styles['inline']}>
            <span>{t('graph.depth')}</span>
            <select className={styles['select']} value={depth} onChange={(e) => setDepth(Number(e.target.value))}>
              {[1, 2, 3].map((n) => (
                <option key={n} value={n}>
                  {t('graph.depthValue', { n })}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <fieldset className={styles['types']}>
          <legend className="sr-only">{t('graph.types')}</legend>
          {TYPES.map((type) => (
            <label key={type} className={styles['inline']}>
              <input
                type="checkbox"
                checked={types.has(type)}
                onChange={(e) => {
                  const next = new Set(types);
                  if (e.target.checked) next.add(type);
                  else next.delete(type);
                  setTypes(next);
                }}
              />
              {t(`graph.type.${type}` as MessageKey)}
            </label>
          ))}
        </fieldset>
        {tags.length > 0 ? (
          <label className={styles['inline']}>
            <span>{t('graph.tag')}</span>
            <select className={styles['select']} value={tag ?? ''} onChange={(e) => setTag(e.target.value === '' ? null : e.target.value)}>
              <option value="">{t('graph.tag.all')}</option>
              {tags.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <div className={styles['searchRow']}>
          <input
            className={styles['search']}
            type="search"
            dir="auto"
            aria-label={t('graph.search')}
            placeholder={t('graph.search.placeholder')}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        {matches.length > 0 ? (
          <ul className={styles['results']} aria-label={t('graph.search')}>
            {matches.map((n) => (
              <li key={n.id}>
                <button
                  type="button"
                  className={styles['linkButton']}
                  dir="auto"
                  aria-label={t('graph.focus', { title: n.title.trim() === '' ? t('rel.untitled') : n.title })}
                  onClick={() => {
                    setFocus((f) => ({ id: n.id, tick: f.tick + 1 }));
                    setDisplay('canvas');
                  }}
                >
                  {n.title.trim() === '' ? t('rel.untitled') : n.title}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <div className={styles['viewRow']}>
          <SegmentedControl<Display>
            label={t('graph.view')}
            value={display}
            onValueChange={setDisplay}
            options={[
              { value: 'canvas', label: t('graph.view.canvas') },
              { value: 'list', label: t('graph.view.list') },
            ]}
          />
          {display === 'canvas' && !reduced ? (
            <IconButton label={paused ? t('graph.resume') : t('graph.pause')} size="sm" onClick={() => setPaused((p) => !p)}>
              {paused ? <Play size={15} aria-hidden="true" /> : <Pause size={15} aria-hidden="true" />}
            </IconButton>
          ) : null}
        </div>
      </div>

      <div className={styles['body']}>
        {shown.nodes.length === 0 ? (
          <p className={styles['empty']}>{t('graph.empty')}</p>
        ) : display === 'canvas' ? (
          <>
            <GraphCanvas
              graph={shown}
              focusId={focus.id ?? center}
              focusTick={focus.tick}
              reduced={reduced}
              paused={paused}
              onOpen={open}
            />
            <p className={styles['hint']}>{reduced ? t('graph.reducedMotion') : paused ? t('graph.paused') : t('graph.canvasHint')}</p>
          </>
        ) : (
          <ConnectionsList graph={shown} centerId={center} onOpen={open} />
        )}
      </div>
      <footer className={styles['footer']} aria-live="polite">
        {t('graph.stats', { nodes: shown.nodes.length, edges: shown.edges.length })}
      </footer>
    </aside>
  );
}
