import { useCallback, useMemo, useState } from 'react';
import { simState } from '@/platform/web/simRegistry';
import { platform } from '@/app/services';
import { IconButton } from '@/ui/IconButton';
import { VirtualList } from '@/ui/VirtualList';
import { UiIcon } from '@/ui/icons/UiIcon';
import { ConsoleView } from '../run/ConsoleView';
import { BuildService, type BuildRequest } from './buildService';
import { getBuildRaw, useBuild } from './buildStore';
import { formatDiagnosticSuffix, projectNameOf, type BuildDiagnostic } from './msbuildParser';
import { IssueRow, locationOf } from './IssueRow';
import '../dotnet/tools.css';

type Row = { t: 'group'; key: string; name: string; errors: number; warnings: number; collapsed: boolean } | { t: 'issue'; d: BuildDiagnostic };

const rawSeverity = (line: string): string | undefined => (/: error [A-Za-z]+\d+:|^\s*error [A-Za-z]+\d+:|Build FAILED/.test(line) ? 'error' : /: warning [A-Za-z]+\d+:/.test(line) ? 'warning' : undefined);

export default function BuildPanel() {
  const st = useBuild();
  const [tab, setTab] = useState<'issues' | 'output'>('issues');
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [follow, setFollow] = useState(true);
  const [demoErr, setDemoErr] = useState(simState.forceBuildError);
  const isWeb = !platform().system.capabilities.nativePty;
  const { summary } = st;
  const infos = summary.diagnostics.filter((d) => d.severity === 'info').length;

  const rows = useMemo<Row[]>(() => {
    const visible = summary.diagnostics.filter((d) => (d.severity === 'error' ? st.showErrors : d.severity === 'warning' ? st.showWarnings : st.showMessages));
    const groups = new Map<string, BuildDiagnostic[]>();
    for (const d of visible) {
      const k = d.project ?? '';
      const l = groups.get(k);
      if (l) l.push(d);
      else groups.set(k, [d]);
    }
    const out: Row[] = [];
    for (const [key, list] of groups) {
      const isCol = collapsed.has(key);
      out.push({ t: 'group', key, name: key ? projectNameOf(key) : 'Solution', errors: list.filter((d) => d.severity === 'error').length, warnings: list.filter((d) => d.severity === 'warning').length, collapsed: isCol });
      if (!isCol) for (const d of list) out.push({ t: 'issue', d });
    }
    return out;
  }, [summary, st.showErrors, st.showWarnings, st.showMessages, collapsed]);

  const toggle = useCallback((key: string) => setCollapsed((s) => { const n = new Set(s); if (n.has(key)) n.delete(key); else n.add(key); return n; }), []);
  const renderRow = useCallback(
    (i: number) => {
      const r = rows[i];
      if (!r) return null;
      if (r.t === 'group') {
        return (
          <div className="kc-row" data-group onClick={() => toggle(r.key)}>
            <UiIcon name={r.collapsed ? 'chevron-right' : 'chevron-down'} size={14} />
            <UiIcon name="package" size={14} />
            <span>{r.name}</span>
            {r.errors > 0 && <span className="kc-badge"><UiIcon name="error" size={12} className="kc-sev-error" />{r.errors}</span>}
            {r.warnings > 0 && <span className="kc-badge"><UiIcon name="warning" size={12} className="kc-sev-warning" />{r.warnings}</span>}
          </div>
        );
      }
      const d = r.d;
      return (
        <div style={{ paddingLeft: 22, height: '100%' }}>
          <IssueRow severity={d.severity} message={`${d.message}${formatDiagnosticSuffix(d)}`} code={d.code} location={locationOf(d.file, d.line, d.column)} tooltip={`${d.file ?? ''}${d.line ? `(${d.line},${d.column ?? 1})` : ''}\n${d.code} ${d.message}`} onOpen={() => BuildService.open(d)} />
        </div>
      );
    },
    [rows, toggle],
  );
  const onActivate = useCallback((i: number) => { const r = rows[i]; if (!r) return; if (r.t === 'group') toggle(r.key); else BuildService.open(r.d); }, [rows, toggle]);

  const running = st.status === 'running';
  const elapsed = st.endedAt && st.startedAt ? ((st.endedAt - st.startedAt) / 1000).toFixed(1) : undefined;
  const footCls = st.status === 'succeeded' ? 'kc-ok' : st.status === 'failed' ? 'kc-err' : '';
  const label = st.status === 'idle' ? 'No build has been run yet.' : `${st.title}: ${st.status === 'running' ? 'in progress…' : st.status === 'succeeded' ? 'succeeded' : st.status === 'cancelled' ? 'cancelled' : 'FAILED'} — ${summary.errorCount} error(s), ${summary.warningCount} warning(s)${elapsed ? ` — ${elapsed} s` : ''}`;
  const toggleBtn = (on: boolean, key: 'showErrors' | 'showWarnings' | 'showMessages', icon: 'error' | 'warning' | 'info', n: number, title: string) => (
    <button className="kc-toggle" data-on={on} aria-pressed={on} data-tooltip={title} onClick={() => useBuild.setState({ [key]: !on })}>
      <UiIcon name={icon} size={13} className={`kc-sev-${icon}`} /> {n}
    </button>
  );

  return (
    <div className="kc-pane">
      <div className="kc-toolbar">
        <IconButton icon="run" title="Run Again" size="sm" disabled={running || !st.lastRequest} onClick={() => st.lastRequest && void BuildService.run(st.lastRequest as BuildRequest)} />
        <IconButton icon="stop" title="Stop Build" size="sm" disabled={!running} onClick={() => void BuildService.stop()} />
        <IconButton icon="build" title="Rebuild Solution" size="sm" disabled={running} onClick={() => void BuildService.buildSolution('rebuild')} />
        <span className="kc-sep" />
        {toggleBtn(st.showErrors, 'showErrors', 'error', summary.errorCount, 'Show errors')}
        {toggleBtn(st.showWarnings, 'showWarnings', 'warning', summary.warningCount, 'Show warnings')}
        {toggleBtn(st.showMessages, 'showMessages', 'info', infos, 'Show messages')}
        <span className="kc-sep" />
        <IconButton icon="expand-all" title="Expand All" size="sm" onClick={() => setCollapsed(new Set())} />
        <IconButton icon="collapse-all" title="Collapse All" size="sm" onClick={() => setCollapsed(new Set(rows.flatMap((r) => (r.t === 'group' ? [r.key] : []))))} />
        <IconButton icon="back" title="Previous Error (Shift+F8)" size="sm" onClick={() => BuildService.navigate(-1)} />
        <IconButton icon="forward" title="Next Error (F8)" size="sm" onClick={() => BuildService.navigate(1)} />
        <span className="kc-spacer" />
        {isWeb && (
          <button className="kc-toggle" data-on={demoErr} data-tooltip="Browser demo only: the simulated compiler reports CS1002 in Program.cs" onClick={() => { simState.forceBuildError = !demoErr; setDemoErr(!demoErr); }}>
            Simulate error
          </button>
        )}
        <span className="kc-seg">
          <button className="kc-toggle" data-on={tab === 'issues'} onClick={() => setTab('issues')}>Issues</button>
          <button className="kc-toggle" data-on={tab === 'output'} onClick={() => setTab('output')}>Output</button>
        </span>
      </div>
      {tab === 'issues' ? (
        rows.length === 0 ? (
          <div className="kc-empty">
            <b>{st.status === 'idle' ? 'Build output will appear here' : running ? 'Building…' : 'No issues'}</b>
            <span>Build Solution <b>Ctrl+F9</b> · Build Project <b>Ctrl+Shift+F9</b></span>
          </div>
        ) : (
          <div className="kc-list">
            <VirtualList count={rows.length} rowHeight={24} ariaLabel="Build issues" renderRow={renderRow} onActivate={onActivate} />
          </div>
        )
      ) : (
        <ConsoleView source={getBuildRaw()} version={st.rawVersion} follow={follow} onFollowChange={setFollow} severity={rawSeverity} emptyText="No build output yet." />
      )}
      <div className={`kc-footer ${footCls}`}>
        <span className="kc-status-dot" data-s={running ? 'running' : st.status === 'failed' ? 'failed' : 'finished'} />
        <span>{label}</span>
        <span className="kc-spacer" />
        <span className="kc-muted" data-tooltip={st.commandLine}>{st.commandLine.length > 80 ? `${st.commandLine.slice(0, 80)}…` : st.commandLine}</span>
      </div>
    </div>
  );
}
