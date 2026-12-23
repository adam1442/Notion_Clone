import { useCallback, useEffect, useMemo, useRef } from 'react';
import { usePluginStore, type PluginRecord } from '@/plugins';
import { Checkbox } from '@/ui/Checkbox';
import { Input } from '@/ui/Input';
import { IconButton } from '@/ui/IconButton';
import { VirtualList, type VirtualListHandle } from '@/ui/VirtualList';
import { showContextMenu, menuSeparator, type MenuItem } from '@/ui/menuStore';
import { issuesUrl, openExternalConfirmed, repositoryUrl, revealPlugin, showPluginsPage, togglePlugin, uninstallPlugin } from './actions';
import { buildDiagnostics } from './diagnostics';
import { PluginDetail } from './PluginDetail';
import { PluginRow } from './PluginRow';
import { copyText } from './parts';
import { isLocked } from './presentation';
import { countGroups, filterAndSort, queryChips, toggleFlagInQuery, type Flag } from './query';
import { setUi, updateIdSet, usePluginUi } from './store';
import { S } from './strings';
import { APP_VERSION } from '@/app/version';

const GROUPS: readonly { flag: Flag; label: string; key: 'enabled' | 'disabled' | 'builtin' | 'error' | 'update' }[] = [
  { flag: 'enabled', label: S.groups.enabled, key: 'enabled' },
  { flag: 'disabled', label: S.groups.disabled, key: 'disabled' },
  { flag: 'builtin', label: S.groups.builtin, key: 'builtin' },
  { flag: 'error', label: S.groups.error, key: 'error' },
  { flag: 'update', label: S.groups.update, key: 'update' },
];

function menuFor(p: PluginRecord): MenuItem[] {
  const locked = isLocked(p);
  const builtin = p.manifest.kind === 'builtin';
  const repo = repositoryUrl(p);
  const issues = issuesUrl(p);
  return [
    { id: 'toggle', label: p.enabled ? 'Disable' : 'Enable', disabled: locked, run: () => void togglePlugin(p, !p.enabled) },
    { id: 'uninstall', label: 'Uninstall…', danger: true, disabled: builtin, run: () => void uninstallPlugin(p) },
    menuSeparator('s1'),
    { id: 'copyId', label: 'Copy Plugin ID', icon: 'copy', run: () => void copyText(p.id, 'Plugin ID') },
    { id: 'copyDiag', label: 'Copy Diagnostics', run: () => void copyText(buildDiagnostics({ record: p, appVersion: APP_VERSION }), 'Diagnostics') },
    { id: 'reveal', label: 'Reveal in Explorer', disabled: builtin, run: () => void revealPlugin(p) },
    { id: 'log', label: 'Show Log', run: () => showPluginsPage({ id: p.id, detailTab: 'runtime' }) },
    menuSeparator('s2'),
    { id: 'repo', label: 'Open Repository…', disabled: !repo, run: () => repo && void openExternalConfirmed(repo) },
    { id: 'issue', label: 'Report Issue…', disabled: !issues, run: () => issues && void openExternalConfirmed(issues) },
  ];
}

export function InstalledTab() {
  const plugins = usePluginStore((s) => s.plugins);
  const query = usePluginUi((s) => s.query);
  const showBuiltin = usePluginUi((s) => s.showBuiltin);
  const selectedId = usePluginUi((s) => s.selectedId);
  const pending = usePluginUi((s) => s.pending);
  const working = usePluginUi((s) => s.working);
  const updates = usePluginUi((s) => s.updates);
  const verified = usePluginUi((s) => s.verifiedPublishers);
  const revealRequest = usePluginUi((s) => s.revealRequest);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<VirtualListHandle>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const updateIds = updateIdSet(updates);
  const counts = useMemo(() => countGroups(plugins, updateIds), [plugins, updateIds]);
  const visible = useMemo(() => filterAndSort(plugins, query, { updates: updateIds, showBuiltin }), [plugins, query, updateIds, showBuiltin]);
  const index = Math.max(0, visible.findIndex((p) => p.id === selectedId));
  const selected = visible.find((p) => p.id === selectedId) ?? visible[0] ?? null;
  const chips = queryChips(query);

  // A deep link (`plugins.show <id>`) scrolls the list to the plugin.
  useEffect(() => {
    if (revealRequest === 0) return;
    const i = visible.findIndex((p) => p.id === usePluginUi.getState().selectedId);
    if (i >= 0) listRef.current?.scrollToIndex(i);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revealRequest]);

  const onToggle = useCallback((record: PluginRecord, enable: boolean) => void togglePlugin(record, enable), []);

  const renderRow = useCallback(
    (i: number) => {
      const p = visible[i];
      if (!p) return null;
      return <PluginRow record={p} verified={verified.has(p.manifest.publisher.toLowerCase())} hasUpdate={updateIds.has(p.id)} pendingEnabled={pending[p.id]} working={working.has(p.id)} onToggle={onToggle} />;
    },
    [visible, verified, updateIds, pending, working, onToggle],
  );

  const onListKeyDown = (e: React.KeyboardEvent): void => {
    const p = visible[index];
    if (!p) return;
    if (e.key === ' ') {
      e.preventDefault();
      if (!isLocked(p)) void togglePlugin(p, !(pending[p.id] ?? p.enabled));
    } else if (e.key === 'Delete' && p.manifest.kind !== 'builtin') {
      e.preventDefault();
      void uninstallPlugin(p);
    } else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
      e.preventDefault();
      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
      showContextMenu({ clientX: rect.left + 80, clientY: rect.top + 60, preventDefault: () => undefined }, menuFor(p));
    }
  };

  const onRootKeyDown = (e: React.KeyboardEvent): void => {
    const inInput = (e.target as HTMLElement).tagName === 'INPUT';
    if ((e.key === '/' && !inInput) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f')) {
      e.preventDefault();
      searchRef.current?.focus();
      searchRef.current?.select();
    }
  };

  return (
    <div ref={rootRef} className="pm-installed" onKeyDown={onRootKeyDown}>
      <div className="pm-toolbar">
        <div className="pm-search">
          <Input
            ref={searchRef}
            type="search"
            value={query}
            placeholder={S.search.placeholder}
            aria-label={S.search.label}
            onChange={(e) => setUi({ query: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && query) {
                e.stopPropagation();
                setUi({ query: '' });
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                listRef.current?.focus();
              }
            }}
          />
          {query && <IconButton icon="close" title={S.search.clear} size="sm" onClick={() => { setUi({ query: '' }); searchRef.current?.focus(); }} />}
        </div>
        <div className="pm-groups" role="group" aria-label="Filter">
          {GROUPS.map((g) => (
            <button key={g.flag} type="button" className="pm-group" aria-pressed={chips.some((c) => c.id === `flag:${g.flag}`)} disabled={counts[g.key] === 0 && !chips.some((c) => c.id === `flag:${g.flag}`)} onClick={() => setUi({ query: toggleFlagInQuery(query, g.flag) })}>
              {g.label} <span className="pm-count">{counts[g.key]}</span>
            </button>
          ))}
          <Checkbox checked={showBuiltin} onChange={(v) => setUi({ showBuiltin: v })} label={S.showBuiltin} />
        </div>
        {chips.length > 0 && (
          <div className="pm-chips" aria-label="Active filters">
            {chips.map((c) => (
              <span key={c.id} className="pm-chip">
                {c.label}
                <button type="button" className="pm-chip-x" aria-label={`Remove filter ${c.label}`} onClick={() => setUi({ query: c.remove() })}>×</button>
              </span>
            ))}
          </div>
        )}
      </div>
      <div className="pm-split">
        <div className="pm-list" onKeyDown={onListKeyDown} onContextMenu={(e) => {
          const row = (e.target as HTMLElement).closest('.vrow');
          if (!row) return;
          const i = Math.round(parseFloat((row as HTMLElement).style.top) / 56);
          const p = visible[i];
          if (!p) return;
          setUi({ selectedId: p.id });
          showContextMenu(e, menuFor(p));
        }}>
          {visible.length === 0 ? (
            <div className="pm-empty" role="status">{plugins.length === 0 ? S.emptyInstalled : S.emptyFiltered}</div>
          ) : (
            <VirtualList
              ref={listRef}
              ariaLabel={S.listLabel}
              className="pm-vlist"
              count={visible.length}
              rowHeight={56}
              activeIndex={index}
              onActiveIndexChange={(i) => visible[i] && setUi({ selectedId: visible[i].id })}
              onActivate={() => rootRef.current?.querySelector<HTMLElement>('[data-pm-detail]')?.focus()}
              renderRow={renderRow}
            />
          )}
        </div>
        <div className="pm-detail-wrap">{selected ? <PluginDetail key={selected.id} record={selected} /> : <div className="pm-empty">{S.noSelection}</div>}</div>
      </div>
    </div>
  );
}
