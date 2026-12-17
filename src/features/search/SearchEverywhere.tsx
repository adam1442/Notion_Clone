import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check } from 'lucide-react';
import { VirtualList, type VirtualListHandle } from '@/ui/VirtualList';
import { FileIcon } from '@/ui/icons/FileIcon';
import { UiIcon } from '@/ui/icons/UiIcon';
import { showContextMenu } from '@/ui/menuStore';
import { searchResultMenu } from './resultMenu';
import type { SymbolId } from '@/ui/icons/sprite';
import { useFileIndexState } from '@/features/project/fileIndex';
import { Hl } from './Highlight';
import { PreviewPane } from './PreviewPane';
import { SearchSession, type SessionState } from './controller';
import { closePopup, type SeTab } from './popupStore';
import type { SearchResult } from './types';

const TABS: Array<{ id: SeTab; label: string }> = [
  { id: 'all', label: 'All' }, { id: 'classes', label: 'Classes' }, { id: 'files', label: 'Files' },
  { id: 'symbols', label: 'Symbols' }, { id: 'actions', label: 'Actions' }, { id: 'text', label: 'Text' },
];

export function ResultIcon({ r }: { r: SearchResult }) {
  if (r.fileName) return <FileIcon name={r.fileName} />;
  if (r.symbol) return <FileIcon symbol={r.symbol as SymbolId} />;
  if (r.icon) return <UiIcon name={r.icon} size={16} />;
  return <span style={{ width: 16 }} />;
}

export default function SearchEverywhere({ tab: initialTab, initial }: { tab: SeTab; initial?: string }) {
  const [tab, setTab] = useState<SeTab>(initialTab);
  const [query, setQuery] = useState(initial ?? '');
  const [state, setState] = useState<SessionState>({ results: [], busy: false, metrics: null });
  const [active, setActive] = useState(0);
  const [nonProject, setNonProject] = useState(false);
  const [preview, setPreview] = useState(false);
  const listRef = useRef<VirtualListHandle>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const nonProjectRef = useRef(false);
  nonProjectRef.current = nonProject;
  const indexing = useFileIndexState((s) => s);

  const sessionRef = useRef<SearchSession | null>(null);
  const latest = useRef({ query, tab });
  latest.current = { query, tab };
  useEffect(() => {
    const s = new SearchSession(setState, () => nonProjectRef.current);
    sessionRef.current = s;
    s.run(latest.current.query, latest.current.tab, true);
    return () => { s.dispose(); sessionRef.current = null; };
  }, []);
  useEffect(() => { sessionRef.current?.run(query, tab); setActive(0); }, [query, tab, nonProject]);
  useEffect(() => { inputRef.current?.focus(); inputRef.current?.select(); }, []);

  const results = state.results;
  const run = useCallback((r: SearchResult | undefined) => { if (r && !r.disabled) { closePopup(); r.run(); } }, []);
  const move = (to: number): void => {
    const i = Math.max(0, Math.min(results.length - 1, to));
    setActive(i);
    listRef.current?.scrollToIndex(i);
  };
  const cycleTab = (d: number): void => setTab(TABS[(TABS.findIndex((t) => t.id === tab) + d + TABS.length) % TABS.length].id);

  const onKeyDown = (e: React.KeyboardEvent): void => {
    switch (e.key) {
      case 'Escape': e.preventDefault(); closePopup(); break;
      case 'ArrowDown': e.preventDefault(); move(active + 1); break;
      case 'ArrowUp': e.preventDefault(); move(active - 1); break;
      case 'PageDown': e.preventDefault(); move(active + 8); break;
      case 'PageUp': e.preventDefault(); move(active - 8); break;
      case 'Enter': e.preventDefault(); run(results[active]); break;
      case 'Tab': e.preventDefault(); cycleTab(e.shiftKey ? -1 : 1); break;
      default:
        if ((e.ctrlKey || e.metaKey) && e.code === 'KeyP') { e.preventDefault(); setPreview((p) => !p); }
    }
  };

  const renderRow = useCallback(
    (i: number) => {
      const r = results[i];
      if (!r) return null;
      return (
        <div className={`se-row${r.disabled ? ' dim' : ''}`} onMouseDown={(e) => { e.preventDefault(); if (e.button === 0) run(r); }} onContextMenu={(e) => { setActive(i); showContextMenu(e, searchResultMenu(r, run)); }}>
          <ResultIcon r={r} />
          <span className="se-title" dir="auto"><Hl text={r.title} ranges={r.titleRanges} /></span>
          {r.detail ? <span className="se-detail" dir="auto"><Hl text={r.detail} ranges={r.detailRanges} /></span> : null}
          <span className="se-spacer" />
          {tab === 'all' ? <span className="se-group">{r.group}</span> : null}
          {r.checked ? <Check size={14} /> : null}
          {r.shortcut ? <kbd className="se-kbd">{r.shortcut}</kbd> : null}
        </div>
      );
    },
    [results, run, tab],
  );

  const cur = results[active];
  const showIndexing = (tab === 'files' || tab === 'all') && indexing.state === 'indexing';
  return createPortal(
    <div className="se-backdrop" onMouseDown={closePopup}>
      <div className="se" role="dialog" aria-label="Search Everywhere" onMouseDown={(e) => e.stopPropagation()}>
        <div className="se-head">
          <div className="se-tabs" role="tablist">
            {TABS.map((t) => (
              <button key={t.id} role="tab" aria-selected={t.id === tab} className={`se-tab${t.id === tab ? ' on' : ''}`} onMouseDown={(e) => { e.preventDefault(); setTab(t.id); inputRef.current?.focus(); }}>{t.label}</button>
            ))}
          </div>
          <label className="se-np"><input type="checkbox" checked={nonProject} onChange={(e) => setNonProject(e.target.checked)} /> Include non-project items</label>
        </div>
        <input ref={inputRef} className="se-input" dir="auto" spellCheck={false} placeholder={tab === 'actions' ? 'Type an action name…' : 'Type / to see commands, or search files, classes, symbols, actions and text'} value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={onKeyDown} aria-label="Search" />
        <div className="se-body">
          <div className="se-list">
            {results.length > 0 ? (
              <VirtualList ref={listRef} count={results.length} rowHeight={28} ariaLabel="Results" renderRow={renderRow} activeIndex={active} onActiveIndexChange={setActive} onActivate={(i) => run(results[i])} />
            ) : (
              <div className="se-empty">{state.busy ? 'Searching…' : showIndexing ? `Indexing… ${indexing.count.toLocaleString()} files` : query.trim() ? 'Nothing found' : 'Start typing to search'}</div>
            )}
          </div>
          {preview ? <PreviewPane className="se-preview" path={cur?.path} line={cur?.line} column={cur?.column} /> : null}
        </div>
        <div className="se-foot">
          <span>↑↓ navigate</span><span>Enter open</span><span>Tab switch tab</span><span>Ctrl+P preview</span><span>Esc close</span>
          <span className="se-spacer" />
          {showIndexing && results.length > 0 ? <span>Indexing… {indexing.count.toLocaleString()} files</span> : null}
          {state.busy ? <span className="se-busy">searching…</span> : state.metrics?.totalMs != null ? <span>{results.length} results · {state.metrics.totalMs.toFixed(0)} ms</span> : null}
        </div>
      </div>
    </div>,
    document.body,
  );
}
