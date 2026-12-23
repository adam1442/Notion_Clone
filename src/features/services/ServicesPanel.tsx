import { lazy, Suspense, useEffect, useMemo, type ReactNode } from 'react';
import { appLog } from '@/core/log';
import { setVisibleInterval } from '@/core/async';
import { useLayout } from '@/state/layout.store';
import { IconButton } from '@/ui/IconButton';
import { UiIcon } from '@/ui/icons/UiIcon';
import { useBuild } from '../build/buildStore';
import { BuildService } from '../build/buildService';
import { LineRing, taskRegistry, useActiveTasks } from '../dotnet/taskRunner';
import { LanguageServerManager } from '../lsp/LanguageServerManager';
import { useLspLog, lspLogStore } from '../lsp/stores/logStore';
import { useLanguageServerStatus } from '../lsp/stores/statusStore';
import { ConsoleView } from '../run/ConsoleView';
import { isActiveStatus, RunService, useRuns } from '../run/runService';
import { terminals, useTerminals } from '../terminal/terminalStore';
import { fmtBytes, MAX_SAMPLES, pollMemory, useMemorySamples, useServicesUi, type OutputSource } from './servicesStore';
import { useState, useSyncExternalStore } from 'react';
import '../dotnet/tools.css';
import { writeClipboard } from '@/ui/clipboard';
import { usePreviewHost } from '../xaml/preview/hostStore';
import { sessionsSummary, usePreviewSessions } from '../xaml/preview/sessions';

function Spark({ data, w = 56, h = 16 }: { data: number[] | undefined; w?: number; h?: number }) {
  if (!data || data.length < 2) return <svg className="kc-spark" width={w} height={h} aria-hidden />;
  const max = Math.max(...data);
  const min = Math.min(...data);
  const span = Math.max(1, max - min);
  const pts = data.map((v, i) => `${((i / (MAX_SAMPLES - 1)) * w).toFixed(1)},${(h - 1 - ((v - min) / span) * (h - 3)).toFixed(1)}`).join(' ');
  return (
    <svg className="kc-spark" width={w} height={h} aria-hidden>
      <polyline points={pts} fill="none" stroke="var(--accent)" strokeWidth="1.3" />
    </svg>
  );
}

interface Node {
  id: string;
  title: string;
  group?: boolean;
  status?: string;
  pid?: number;
  kv?: [string, string][];
  actions?: { title: string; icon: 'stop' | 'run' | 'close' | 'info'; run(): void }[];
}

function useNodes(): Node[] {
  const runs = useRuns((s) => s.sessions);
  const build = useBuild();
  const terms = useTerminals((s) => s.tabs);
  const lsp = useLanguageServerStatus();
  const tasks = useActiveTasks((s) => s.tasks);
  const pv = usePreviewHost();
  const pvSessions = usePreviewSessions((r) => sessionsSummary(r));
  const pvCost = usePreviewSessions((r) => Object.values(r.sessions).filter((x) => x.renderCount > 0).map((x) => `${x.path.split(/[\\/]/).pop()} ${x.elapsedMs ?? '?'} ms / ${x.imageKb} KB${x.suspended ? ' (hidden)' : ''}`).join('; ') || '—');
  const samples = useMemorySamples((s) => s.samples);
  const showWin = (id: string): void => useLayout.getState().showToolWindow(id);
  return useMemo(() => {
    const out: Node[] = [{ id: 'app', title: 'Kekenik Code (application)', status: 'running', kv: [['Process', 'IDE shell + web view']] }];
    out.push({ id: 'g:lsp', title: 'Language Server', group: true });
    out.push({
      id: 'lsp', title: lsp.serverName ?? 'C# language server', status: lsp.state, pid: lsp.pid,
      kv: [['State', lsp.state + (lsp.progressMessage ? ` — ${lsp.progressMessage}` : '')], ['Server', lsp.serverName ?? '—'], ['Mode', lsp.demo ? 'demo (browser heuristic server)' : 'native'], ['Started', lsp.startedAt ? new Date(lsp.startedAt).toLocaleTimeString() : '—'], ['Retries', String(lsp.retries)]],
      actions: [
        { title: 'Restart', icon: 'run', run: () => void LanguageServerManager.restart() },
        { title: 'Stop', icon: 'stop', run: () => void LanguageServerManager.stop() },
        { title: 'Show Log', icon: 'info', run: () => { useServicesUi.getState().setTab('output'); useServicesUi.getState().setOutput('lsp'); } },
      ],
    });
    out.push({ id: 'g:xpv', title: 'XAML Preview', group: true });
    out.push({
      id: 'xpv', title: pv.demo ? 'XAML preview host (demo renderer)' : 'XamlPreviewHost.exe', status: pv.state === 'ready' ? 'running' : pv.state === 'failed' || pv.state === 'missing' || pv.state === 'runtimeMissing' ? 'failed' : pv.state, pid: pv.pid,
      kv: [['State', pv.state + (pv.message ? ` — ${pv.message.split('\n')[0]}` : '')], ['Host', pv.version ? `${pv.version} · ${pv.runtime ?? ''}` : '—'], ['PID', pv.pid ? String(pv.pid) : '—'], ['Working set', pv.pid ? fmtBytes(samples[String(pv.pid)]?.at(-1)) : '—'], ['Renders', `${pv.renders}${pv.lastMs !== undefined ? ` (last ${pv.lastMs} ms)` : ''}`], ['Auto-restarts', String(pv.retries)], ['Preview sessions', pvSessions], ['Per session', pvCost], ['Path', pv.path ?? '—']],
      actions: [
        { title: 'Restart', icon: 'run', run: () => void import('../xaml/preview/hostClient').then((m) => m.previewHost.restart()) },
        { title: 'Stop', icon: 'stop', run: () => void import('../xaml/preview/hostClient').then((m) => m.previewHost.stop('services')) },
      ],
    });
    out.push({ id: 'g:build', title: 'Build', group: true });
    out.push({
      id: 'build', title: build.title || 'Build', status: build.status,
      kv: [['Status', build.status], ['Command', build.commandLine || '—'], ['Errors / warnings', `${build.summary.errorCount} / ${build.summary.warningCount}`]],
      actions: [{ title: 'Stop', icon: 'stop', run: () => void BuildService.stop() }, { title: 'Show Build window', icon: 'info', run: () => showWin('build') }],
    });
    out.push({ id: 'g:run', title: `Run sessions (${runs.length})`, group: true });
    for (const r of runs) {
      const acts: NonNullable<Node['actions']> = [
        { title: 'Rerun', icon: 'run', run: () => void RunService.rerun(r.id) },
        { title: 'Stop', icon: 'stop', run: () => void RunService.stop(r.id) },
        { title: 'Show Run window', icon: 'info', run: () => { RunService.setActive(r.id); showWin('run'); } },
      ];
      out.push({
        id: `run:${r.id}`, title: r.title, status: r.status, pid: r.pid,
        kv: [['Status', r.status], ['Started', new Date(r.startedAt).toLocaleTimeString()], ['Exit code', r.exitCode == null ? '—' : String(r.exitCode)], ['URL', r.url ?? '—'], ['Command', r.commandLine]],
        actions: acts.filter((a) => a.title !== 'Stop' || isActiveStatus(r.status)),
      });
    }
    out.push({ id: 'g:term', title: `Terminals (${terms.length})`, group: true });
    for (const t of terms) {
      out.push({
        id: `term:${t.id}`, title: t.title, status: t.status === 'exited' ? 'finished' : 'running', pid: t.pid,
        kv: [['Status', t.status], ['Directory', t.cwd], ['Profile', t.profileId]],
        actions: [{ title: 'Close', icon: 'close', run: () => terminals.close(t.id) }, { title: 'Show Terminal', icon: 'info', run: () => { terminals.setActive(t.id); showWin('terminal'); } }],
      });
    }
    const bg = tasks.filter((t) => !['run', 'build'].includes(t.kind));
    if (bg.length) out.push({ id: 'g:tasks', title: `Background tasks (${bg.length})`, group: true });
    for (const t of bg) out.push({ id: `task:${t.id}`, title: t.label, status: 'running', pid: t.pid, kv: [['Kind', t.kind], ['Command', t.commandLine], ['Started', new Date(t.startedAt).toLocaleTimeString()]], actions: [{ title: 'Stop', icon: 'stop', run: () => void taskRegistry.cancel(t.id) }] });
    return out;
  }, [runs, build, terms, lsp, tasks, pv, samples]);
}

function Tree() {
  const nodes = useNodes();
  const samples = useMemorySamples((s) => s.samples);
  const selected = useServicesUi((s) => s.selected);
  const select = useServicesUi((s) => s.select);
  const sel = nodes.find((n) => n.id === selected) ?? nodes[0];
  const key = (n: Node): string => (n.id === 'app' ? 'app' : n.pid !== undefined ? String(n.pid) : '');
  const mem = (n: Node): number[] | undefined => samples[key(n)];
  return (
    <div className="kc-services">
      <div className="kc-services-tree" role="tree" aria-label="Services">
        {nodes.map((n) =>
          n.group ? (
            <div key={n.id} className="kc-svc" style={{ fontWeight: 600, color: 'var(--text-2)' }}><UiIcon name="chevron-down" size={13} />{n.title}</div>
          ) : (
            <div key={n.id} className="kc-svc" data-indent={n.id === 'app' ? undefined : 1} data-active={n.id === sel?.id} role="treeitem" aria-selected={n.id === sel?.id} onClick={() => select(n.id)}>
              <span className="kc-status-dot" data-s={n.status === 'ready' || n.status === 'running' || n.status === 'building' || n.status === 'indexing' ? 'running' : n.status === 'failed' || n.status === 'crashed' ? 'failed' : 'finished'} />
              <span className="kc-svc-title">{n.title}</span>
              {n.pid !== undefined && <span className="kc-muted">{n.pid}</span>}
              <Spark data={mem(n)} />
            </div>
          ),
        )}
      </div>
      <div className="kc-svc-detail">
        {sel && (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <b style={{ fontSize: 14 }}>{sel.title}</b>
              <span className="kc-spacer" />
              {sel.actions?.map((a) => <IconButton key={a.title} icon={a.icon} title={a.title} size="sm" onClick={a.run} />)}
            </div>
            <dl className="kc-kv">
              {sel.pid !== undefined && (<><dt>PID</dt><dd>{sel.pid}</dd></>)}
              {(sel.id === 'app' || sel.pid !== undefined) && (<><dt>Memory</dt><dd>{fmtBytes(mem(sel)?.[mem(sel)!.length - 1])}</dd></>)}
              {sel.kv?.map(([k, v]) => (<span key={k} style={{ display: 'contents' }}><dt>{k}</dt><dd>{v}</dd></span>))}
            </dl>
            {(sel.id === 'app' || sel.pid !== undefined) && (
              <div>
                <div className="kc-muted" style={{ fontSize: 12, marginBottom: 4 }}>Memory, last {MAX_SAMPLES} samples (5 s interval, polled only while this window is visible)</div>
                <Spark data={mem(sel)} w={360} h={56} />
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function useAppLogVersion(): number {
  return useSyncExternalStore(appLog.subscribe, appLog.version);
}

const LanguageFeaturesView = lazy(() => import('../lsp/diagnostics/LanguageFeaturesView'));
const ProjectLoadView = lazy(() => import('../xaml/codebehind/projectLoad/ProjectLoadView'));

function Output() {
  const source = useServicesUi((s) => s.output);
  const setOutput = useServicesUi((s) => s.setOutput);
  const lspVersion = useLspLog((s) => s.version);
  const appVersion = useAppLogVersion();
  const [follow, setFollow] = useState(true);
  const version = source === 'lsp' ? lspVersion : appVersion;
  const isLoad = source === 'projectLoad' || source === 'features';
  const ring = useMemo(() => {
    const r = new LineRing(5000);
    if (isLoad) return r;
    if (source === 'lsp') for (const l of lspLogStore.lines()) r.push(`[${new Date(l.t).toISOString().slice(11, 23)}] ${l.level.padEnd(6)} ${l.text}`);
    else for (const l of appLog.lines()) r.push(`[${new Date(l.t).toISOString().slice(11, 23)}] ${l.level.padEnd(5)} ${l.scope}: ${l.text}`);
    return r;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, version]);
  const tab = (id: OutputSource, label: string): ReactNode => <button className="kc-toggle" data-on={source === id} onClick={() => setOutput(id)}>{label}</button>;
  return (
    <div className="kc-pane">
      <div className="kc-toolbar">
        <span className="kc-seg">{tab('lsp', 'Language Server Log')}{tab('app', 'Application Log')}{tab('projectLoad', 'Project Load')}{tab('features', 'Language Features')}</span>
        <span className="kc-spacer" />
        {!isLoad && <IconButton icon="copy" title="Copy All" size="sm" onClick={() => void writeClipboard(ring.lines().join('\n'))} />}
        {!isLoad && <IconButton icon="trash" title="Clear" size="sm" onClick={() => (source === 'lsp' ? lspLogStore.clear() : appLog.clear())} />}
      </div>
      {isLoad ? <Suspense fallback={null}>{source === 'features' ? <LanguageFeaturesView /> : <ProjectLoadView />}</Suspense> : <ConsoleView source={ring} version={version} follow={follow} onFollowChange={setFollow} severity={(l) => (/ error /i.test(l) ? 'error' : / warn /i.test(l) ? 'warning' : undefined)} emptyText="Nothing logged yet." />}
    </div>
  );
}

export default function ServicesPanel() {
  const tab = useServicesUi((s) => s.tab);
  const setTab = useServicesUi((s) => s.setTab);
  // Memory polling: every 5 s, only while this window is mounted AND the page is visible.
  useEffect(() => {
    void pollMemory();
    return setVisibleInterval(() => void pollMemory(), 5000);
  }, []);
  return (
    <div className="kc-pane">
      <div className="kc-toolbar">
        <span className="kc-seg">
          <button className="kc-toggle" data-on={tab === 'services'} onClick={() => setTab('services')}>Services</button>
          <button className="kc-toggle" data-on={tab === 'output'} onClick={() => setTab('output')}>Output</button>
        </span>
      </div>
      {tab === 'services' ? <Tree /> : <Output />}
    </div>
  );
}
