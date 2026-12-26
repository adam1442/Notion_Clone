import { useCallback, useMemo, useState } from 'react';
import { platform } from '@/app/services';
import { IconButton } from '@/ui/IconButton';
import { Input } from '@/ui/Input';
import { Tabs, type TabItem } from '@/ui/Tabs';
import { UiIcon } from '@/ui/icons/UiIcon';
import { dirname } from '@/platform/path';
import { ConsoleView } from './ConsoleView';
import { HotReloadChip } from '../hotreload/widget';
import { ProfilerRunBanner } from '../profiler/ide/RunBanner';
import { configById } from './configStore';
import { getRunRing, isActiveStatus, RunService, useRuns, type RunSessionMeta } from './runService';
import '../dotnet/tools.css';

interface Ui { filter: string; wrap: boolean; follow: boolean }
const DEFAULT_UI: Ui = { filter: '', wrap: false, follow: true };

const dur = (s: RunSessionMeta): string => {
  const ms = (s.endedAt ?? Date.now()) - s.startedAt;
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;
};

function footerOf(s: RunSessionMeta): { text: string; cls: string } {
  switch (s.status) {
    case 'building':
      return { text: 'Building…', cls: '' };
    case 'running':
      return { text: `Running${s.pid ? ` · PID ${s.pid}` : ''}`, cls: 'kc-ok' };
    case 'stopped':
      return { text: `Process terminated by user${s.exitCode != null ? ` (exit code ${s.exitCode})` : ''} · ${dur(s)}`, cls: '' };
    default:
      return { text: `Process finished with exit code ${s.exitCode ?? '?'} · ${dur(s)}`, cls: s.exitCode === 0 ? 'kc-ok' : 'kc-err' };
  }
}

export default function RunPanel() {
  const sessions = useRuns((s) => s.sessions);
  const activeId = useRuns((s) => s.activeId);
  const active = sessions.find((s) => s.id === activeId) ?? sessions[sessions.length - 1];
  const [uiMap, setUiMap] = useState<Record<string, Ui>>({});
  const ui = (active && uiMap[active.id]) || DEFAULT_UI;
  const setUi = useCallback((p: Partial<Ui>) => active && setUiMap((m) => ({ ...m, [active.id]: { ...(m[active.id] ?? DEFAULT_UI), ...p } })), [active]);
  const onFollow = useCallback((f: boolean) => setUi({ follow: f }), [setUi]);

  const tabs = useMemo<TabItem[]>(() => sessions.map((s) => ({ id: s.id, title: s.title, pinned: s.pinned })), [sessions]);
  const statusOf = (id: string): string => sessions.find((s) => s.id === id)?.status ?? 'finished';

  if (!active) {
    return (
      <div className="kc-empty">
        <b>No run sessions</b>
        <span>Press <b>Shift+F10</b> or use ▶ in the toolbar to run the selected configuration.</span>
      </div>
    );
  }
  const running = isActiveStatus(active.status);
  const cfg = configById(active.configId);
  const cwd = cfg?.cwd || (cfg?.projectPath ? dirname(cfg.projectPath) : undefined);
  const foot = footerOf(active);

  return (
    <div className="kc-pane">
      <Tabs
        tabs={tabs}
        activeId={active.id}
        onActivate={RunService.setActive}
        onClose={RunService.close}
        renderTab={(t) => (
          <span className="kc-tab">
            <span className="kc-status-dot" data-s={statusOf(t.id)} />
            <span className="tab-title">{t.title}</span>
            <button className="tab-close" aria-label={`Close ${t.title}`} tabIndex={-1} onClick={(e) => { e.stopPropagation(); RunService.close(t.id); }}>
              <UiIcon name="close" size={12} strokeWidth={2} />
            </button>
          </span>
        )}
      />
      <div className="kc-toolbar">
        <IconButton icon="run" title="Rerun" shortcut="Ctrl+F5" size="sm" onClick={() => void RunService.rerun(active.id)} />
        <IconButton icon="stop" title="Stop" shortcut="Ctrl+F2" size="sm" disabled={!running} onClick={() => void RunService.stop(active.id)} />
        <span className="kc-sep" />
        <IconButton icon="expand-all" title="Scroll to End" size="sm" active={ui.follow} onClick={() => setUi({ follow: !ui.follow })} />
        <IconButton icon="menu" title="Soft-Wrap" size="sm" active={ui.wrap} onClick={() => setUi({ wrap: !ui.wrap })} />
        <IconButton icon="trash" title="Clear All" size="sm" onClick={() => RunService.clear(active.id)} />
        <IconButton icon="structure" title={active.pinned ? 'Unpin Tab' : 'Pin Tab'} size="sm" active={active.pinned} onClick={() => RunService.togglePin(active.id)} />
        <IconButton icon="close" title="Close Tab" size="sm" onClick={() => RunService.close(active.id)} />
        <span className="kc-spacer" />
        {active.hotReload && <HotReloadChip runId={active.id} />}
        {active.url && (
          <button className="kc-chip" data-tooltip={active.url} onClick={() => void platform().system.openExternal(active.url!)}>
            <UiIcon name="forward" size={12} /> Open in Browser
          </button>
        )}
        <Input className="kc-filter" placeholder="Filter output" value={ui.filter} onChange={(e) => setUi({ filter: e.target.value })} aria-label="Filter output" />
      </div>
      <ProfilerRunBanner />
      <ConsoleView
        source={getRunRing(active.id)}
        version={active.version}
        filter={ui.filter}
        wrap={ui.wrap}
        follow={ui.follow}
        onFollowChange={onFollow}
        cwd={cwd}
        emptyText={active.status === 'building' ? 'Building… output appears in the Build window.' : undefined}
      />
      <div className={`kc-footer ${foot.cls}`}>
        <span className="kc-status-dot" data-s={active.status} />
        <span>{foot.text}</span>
        <span className="kc-spacer" />
        <span className="kc-muted" data-tooltip={active.commandLine}>{active.commandLine.length > 90 ? `${active.commandLine.slice(0, 90)}…` : active.commandLine}</span>
      </div>
    </div>
  );
}
