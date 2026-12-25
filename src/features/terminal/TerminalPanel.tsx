import { rafCoalesce } from '@/core/observe';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { throttle } from '@/core/async';
import { fromFileUri } from '@/platform/path';
import { useSettings } from '@/state/settings.store';
import { IconButton } from '@/ui/IconButton';
import { Input } from '@/ui/Input';
import { Tabs, type TabItem } from '@/ui/Tabs';
import { UiIcon } from '@/ui/icons/UiIcon';
import { menuSeparator, showContextMenu, showMenuBelow } from '@/ui/menuStore';
import { getSetting } from '../dotnet/toolSettings';
import { terminals, loadShells, useTerminals, groupOf, MAX_PANES } from './terminalStore';
import { applyOptionsToAll, applyThemeToAll, copySelection, createLive, disposeAllLive, disposeLive, getLive, openLive, pasteInto, type LiveTerminal } from './xtermView';
import '../dotnet/tools.css';
import { observeResize } from '@/ui/observers';

const quote = (p: string): string => (/\s|[&()^;,]/.test(p) ? `"${p}"` : p);

/** Paths from an Explorer drag (custom MIME), `text/uri-list`, `text/plain` or OS files. */
function droppedPaths(dt: DataTransfer): string[] {
  const custom = dt.getData('application/x-kekenik-paths');
  if (custom) {
    try {
      const l = JSON.parse(custom) as string[];
      if (Array.isArray(l)) return l;
    } catch { /* ignore */ }
  }
  const uris = dt.getData('text/uri-list');
  if (uris) return uris.split(/\r?\n/).filter((l) => l && !l.startsWith('#')).map((u) => (u.startsWith('file:') ? fromFileUri(u) : u));
  const text = dt.getData('text/plain');
  if (text) return text.split(/\r?\n/).filter(Boolean);
  return Array.from(dt.files).map((f) => (f as File & { path?: string }).path ?? f.name);
}

function TermHost({ id, visible, divider, canSplit }: { id: string; visible: boolean; divider: boolean; canSplit: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const [lt, setLt] = useState<LiveTerminal | null>(null);
  const [find, setFind] = useState<string | null>(null);

  useEffect(() => {
    let dead = false;
    void createLive(id).then(async (l) => {
      if (dead || !host.current) return;
      host.current.appendChild(l.el);
      await openLive(l);
      setLt(l);
    });
    return () => {
      dead = true;
    };
  }, [id]);

  // Fit on size changes (throttled) and whenever this tab becomes visible.
  useEffect(() => {
    if (!lt || !host.current || !visible) return;
    const doFit = (): void => {
      try {
        if (host.current && host.current.clientWidth > 0) lt.fit.fit();
      } catch { /* not measurable yet */ }
    };
    const fitT = throttle(doFit, 60);
    doFit();
    lt.term.refresh(0, Math.max(0, lt.term.rows - 1));
    lt.term.focus();
    const ro = observeResize(host.current, rafCoalesce(fitT));
    return () => ro.disconnect();
  }, [lt, visible]);

  const onContext = (e: React.MouseEvent): void => {
    if (!lt) return;
    showContextMenu(e, [
      { id: 'copy', label: 'Copy', shortcut: 'Ctrl+Shift+C', disabled: !lt.term.hasSelection(), run: () => void copySelection(lt.term) },
      { id: 'paste', label: 'Paste', shortcut: 'Ctrl+Shift+V', run: () => void pasteInto(lt.term) },
      { id: 'all', label: 'Select All', run: () => lt.term.selectAll() },
      menuSeparator('a'),
      { id: 'clear', label: 'Clear', run: () => lt.term.clear() },
      menuSeparator('b'),
      { id: 'split', label: 'Split Right', disabled: !canSplit, run: () => void terminals.split(id) },
      { id: 'closePane', label: 'Close Pane', run: () => { disposeLive(id); terminals.close(id); } },
      { id: 'find', label: 'Find…', run: () => setFind('') },
    ]);
  };

  return (
    <div
      style={{ display: visible ? 'flex' : 'none', flex: 1, minWidth: 0, minHeight: 0, position: 'relative', flexDirection: 'column', borderLeft: divider ? '1px solid var(--border)' : undefined }}
      onPointerDownCapture={() => { if (useTerminals.getState().activeId !== id) terminals.setActive(id); }}
      onContextMenu={onContext}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const paths = droppedPaths(e.dataTransfer);
        if (paths.length && lt) lt.term.paste(paths.map(quote).join(' ') + ' ');
      }}
    >
      {find !== null && (
        <div style={{ position: 'absolute', top: 4, right: 18, zIndex: 3, display: 'flex', gap: 4, background: 'var(--bg-menu)', padding: 4, borderRadius: 6, border: '1px solid var(--border)' }}>
          <Input
            autoFocus
            className="kc-filter"
            placeholder="Find"
            value={find}
            onChange={(e) => { setFind(e.target.value); lt?.search.findNext(e.target.value, { incremental: true }); }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.shiftKey ? lt?.search.findPrevious(find) : lt?.search.findNext(find));
              if (e.key === 'Escape') { setFind(null); lt?.term.focus(); }
            }}
          />
          <IconButton icon="close" title="Close Find" size="sm" onClick={() => { setFind(null); lt?.search.clearDecorations(); lt?.term.focus(); }} />
        </div>
      )}
      <div ref={host} className="kc-term-host" />
    </div>
  );
}

export default function TerminalPanel() {
  const tabs = useTerminals((s) => s.tabs);
  const activeId = useTerminals((s) => s.activeId);
  const shells = useTerminals((s) => s.shells);
  const theme = useSettings((s) => s.theme);
  const scrollback = useSettings((s) => s.values['terminal.scrollback']);
  const fontSize = useSettings((s) => s.values['terminal.fontSize']);
  const fontLook = useSettings((s) => [s.values['terminal.fontFamily'], s.values['terminal.lineHeight'], s.values['terminal.fontWeight'], s.values['terminal.cursorStyle'], s.values['terminal.cursorBlink']].join('|'));
  const [renaming, setRenaming] = useState<string | null>(null);
  const created = useRef(false);

  useEffect(() => {
    void loadShells();
    if (!created.current && useTerminals.getState().tabs.length === 0) {
      created.current = true;
      void terminals.create();
    }
    // Hidden = unmounted: keep xterm instances only while the tab count is small, otherwise free their DOM/renderer.
    return () => {
      const n = useTerminals.getState().tabs.length;
      if (n > getSetting<number>('terminal.detachThreshold')) disposeAllLive();
    };
  }, []);
  useEffect(() => applyThemeToAll(), [theme]);
  useEffect(() => applyOptionsToAll(), [scrollback, fontSize, fontLook]);

  // One strip tab per group (its first pane leads); the title lists every pane.
  const leaders = useMemo(() => tabs.filter((t) => tabs.find((x) => x.group === t.group) === t), [tabs]);
  const activeGroup = tabs.find((t) => t.id === activeId)?.group;
  const activeLeader = leaders.find((t) => t.group === activeGroup)?.id ?? null;
  const items = useMemo<TabItem[]>(() => leaders.map((t) => {
    const g = tabs.filter((x) => x.group === t.group);
    return { id: t.id, title: g.length > 1 ? g.map((x) => x.title).join(' | ') : t.title };
  }), [leaders, tabs]);
  const closeTab = useCallback((id: string) => {
    for (const t of groupOf(useTerminals.getState().tabs, id)) disposeLive(t.id);
    terminals.closeGroup(id);
  }, []);
  const activeGroupSize = groupOf(tabs, activeId).length;
  const profileMenu = (el: HTMLElement): void =>
    showMenuBelow(el, [
      ...shells.map((s) => ({ id: s.id, label: s.name, icon: 'terminal' as const, run: () => void terminals.create({ profileId: s.id }) })),
      menuSeparator('x'),
      { id: 'settings', label: 'Default Profile Is Set in Settings ▸ Terminal', disabled: true },
    ]);

  return (
    <div className="kc-pane">
      <div style={{ display: 'flex', alignItems: 'flex-end' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <Tabs
            tabs={items}
            activeId={activeLeader}
            onActivate={terminals.setActive}
            onClose={closeTab}
            onContextMenu={(id, e) => showContextMenu(e, [{ id: 'rename', label: 'Rename Tab', run: () => setRenaming(id) }, { id: 'split', label: 'Split Right', disabled: groupOf(tabs, id).length >= MAX_PANES, run: () => void terminals.split(id) }, { id: 'close', label: 'Close Tab', run: () => closeTab(id) }])}
            renderTab={(t) => {
              const tab = tabs.find((x) => x.id === t.id);
              return (
                <span className="kc-tab" onDoubleClick={() => setRenaming(t.id)}>
                  <UiIcon name="terminal" size={13} />
                  &nbsp;
                  {renaming === t.id ? (
                    <input
                      autoFocus
                      className="input"
                      style={{ height: 20, width: 110 }}
                      defaultValue={t.title}
                      onBlur={(e) => { terminals.rename(t.id, e.target.value); setRenaming(null); }}
                      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') (e.target as HTMLInputElement).blur(); }}
                    />
                  ) : (
                    <span className="tab-title" style={{ opacity: tab?.status === 'exited' ? 0.55 : 1 }}>{t.title}</span>
                  )}
                  <button className="tab-close" aria-label={`Close ${t.title}`} tabIndex={-1} onClick={(e) => { e.stopPropagation(); closeTab(t.id); }}>
                    <UiIcon name="close" size={12} strokeWidth={2} />
                  </button>
                </span>
              );
            }}
          />
        </div>
        <div className="kc-toolbar" style={{ paddingBottom: 0 }}>
          <IconButton icon="plus" title="New Terminal Tab" size="sm" onClick={() => void terminals.create()} />
          <IconButton icon="columns" title="Split Terminal Right" size="sm" disabled={!activeId || activeGroupSize >= MAX_PANES} onClick={() => void terminals.split()} />
          <IconButton icon="chevron-down" title="Choose Shell Profile" size="sm" onClick={(e) => profileMenu(e.currentTarget)} />
        </div>
      </div>
      {tabs.length === 0 && (
        <div className="kc-empty"><b>No terminals</b><span>Click + to open a new terminal tab.</span></div>
      )}
      <div style={{ display: 'flex', flex: 1, minHeight: 0, minWidth: 0 }}>
        {tabs.map((t) => {
          const inActive = t.group === activeGroup;
          const first = tabs.find((x) => x.group === t.group)?.id === t.id;
          return <TermHost key={t.id} id={t.id} visible={inActive} divider={inActive && !first} canSplit={activeGroupSize < MAX_PANES} />;
        })}
      </div>
    </div>
  );
}

/** Used by tests/dev tooling. */
export const _liveFor = getLive;
