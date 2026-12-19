import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/ui/Button';
import { IconButton } from '@/ui/IconButton';
import { Input } from '@/ui/Input';
import { Select } from '@/ui/Select';
import { notify } from '@/state/notifications.store';
import { writeClipboard } from '@/ui/clipboard';
import { getSetting, useSetting } from '@/features/settings/api';
import { usePowerSaveOn } from '../resources/powerSave';
import type { ProcessStat } from '@/platform/types';
import { METRICS } from './counterParse';
import { COUNTER_SERIES, getCounterRing, installCounters, refreshCountersTool, startCounters, stopCounters, useCounters } from './counters';
import { LineChart } from './LineChart';
import { clearHistory, csv, getRing, markEnded, pauseForHidden, setPaused, startSampling, usePerf } from './sampler';
import { useManualPid, usePerfTargets } from './targets';
import '../dotnet/tools.css';
import './perf.css';

const C = ['#4fa3ff', '#ff9f4a', '#6bd16b', '#d86bff'];
const idx = (k: string): number => COUNTER_SERIES.indexOf(k as never);
const mb = (v: number): string => (!Number.isFinite(v) ? 'n/a' : v >= 1024 ? `${(v / 1024).toFixed(2)} GB` : `${v.toFixed(1)} MB`);
const num = (v: number | undefined, d = 1): string => (v === undefined || !Number.isFinite(v) ? 'n/a' : v.toFixed(d));

/** The .NET process of a tree: skip the `dotnet run` host and console helpers; prefer the largest remaining process. */
export function pickAppProcess(procs: ProcessStat[]): ProcessStat | undefined {
  const hasKids = (p: ProcessStat): boolean => procs.some((q) => q.parent === p.pid);
  const ok = procs.filter((p) => !/^(conhost|msbuild|vbcscompiler|dotnet-counters|dotnet-ef)/i.test(p.name) && !(/^dotnet(\.exe)?/i.test(p.name) && hasKids(p)));
  return (ok.length ? ok : procs).slice().sort((a, b) => b.workingSet - a.workingSet)[0];
}

export default function PerfPanel() {
  const targets = usePerfTargets();
  const perf = usePerf();
  const counters = useCounters();
  const powerSave = usePowerSaveOn();
  const windowMs = (useSetting<number>('performance.windowMinutes') || 5) * 60_000;
  const machine = useSetting<string>('performance.cpuScale') !== 'core';
  const [sel, setSel] = useState('');
  const [pidText, setPidText] = useState('');
  const [help, setHelp] = useState(false);
  const [procOverride, setProcOverride] = useState('auto');
  const target = targets.find((t) => t.key === sel);

  useEffect(() => { // follow the newest session when nothing valid is selected
    if (target || targets.length === 0) return;
    if (!sel || getSetting<boolean>('performance.autoSelect')) setSel(targets[0].key);
  }, [targets, sel, target]);

  useEffect(() => {
    if (target) startSampling(target.pid, target.key);
    else if (sel && usePerf.getState().key === sel && ['sampling', 'paused'].includes(usePerf.getState().status)) markEnded('The session has ended.');
  }, [target?.key, sel]);

  useEffect(() => { void refreshCountersTool(); return () => { pauseForHidden(); void stopCounters(); }; }, []); // unmounted = hidden → nothing keeps running

  useEffect(() => { if (perf.status === 'ended' || perf.status === 'unavailable') void stopCounters(); }, [perf.status]);

  const app = useMemo(() => (procOverride === 'auto' ? pickAppProcess(perf.procs) : perf.procs.find((p) => String(p.pid) === procOverride) ?? pickAppProcess(perf.procs)), [perf.procs, procOverride]);
  useEffect(() => { // optional auto-start of counters (never in Power Save Mode)
    if (app && perf.status === 'sampling' && !powerSave && getSetting<boolean>('performance.counters.autoStart') && counters.tool?.available && !counters.running && counters.pid !== app.pid) void startCounters(app.pid);
  }, [app?.pid, perf.status, counters.tool?.available]);

  const ring = getRing();
  const cRing = getCounterRing();
  const cpu = ring.last(0);
  const state = perf.status === 'sampling' ? `Sampling every ${perf.intervalMs / 1000} s${powerSave ? ' (Power Save)' : ''}` : perf.status === 'paused' ? 'Paused' : perf.status === 'ended' ? 'Process exited — history kept' : perf.status === 'unavailable' ? 'Unavailable' : target ? 'Starting…' : 'No active session';
  const attach = (): void => { const n = Number(pidText.trim()); if (Number.isInteger(n) && n > 0) { useManualPid.setState({ pid: n }); setSel(`manual:${n}`); setPidText(''); } else notify({ kind: 'warning', title: 'Enter a numeric process id', timeoutMs: 2500 }); };
  const leak = async (): Promise<void> => {
    const want = getSetting<string>('performance.leakTool').trim().toLowerCase();
    const { listTools } = await import('../externalTools/model');
    const t = want ? listTools().find((x) => x.id.toLowerCase() === want || x.name.toLowerCase() === want) : undefined;
    if (!t) return void notify({ kind: 'info', title: 'No leak-hunting tool configured', message: 'Define an external tool (for example dotnet-gcdump) and enter its name in Settings ▸ Tools ▸ Performance Monitor.', timeoutMs: 6000 });
    await (await import('../externalTools/runner')).runTool(t);
  };
  const cVal = (k: string): number | undefined => counters.latest[k as keyof typeof counters.latest];

  return (
    <div className="kc-pane pf-pane">
      <div className="kc-toolbar" style={{ flexWrap: 'wrap' }}>
        <Select value={sel} onChange={(v) => { setSel(v); setProcOverride('auto'); }} options={[{ value: '', label: targets.length ? '(select a session)' : '(no running session)' }, ...targets.map((t) => ({ value: t.key, label: t.label }))]} aria-label="Process to monitor" />
        <Input style={{ width: 90 }} inputMode="numeric" placeholder="PID…" value={pidText} onChange={(e) => setPidText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') attach(); }} aria-label="Attach to process id" />
        <Button onClick={attach}>Monitor</Button>
        <span className="kc-sep" />
        <IconButton icon={perf.status === 'paused' ? 'run' : 'stop'} size="sm" title={perf.status === 'paused' ? 'Resume sampling' : 'Pause sampling'} disabled={perf.status !== 'sampling' && perf.status !== 'paused'} onClick={() => setPaused(perf.status !== 'paused')} />
        <IconButton icon="trash" size="sm" title="Clear history" onClick={clearHistory} />
        <IconButton icon="copy" size="sm" title="Copy history as CSV" onClick={() => void writeClipboard(csv()).then(() => notify({ kind: 'success', title: 'CSV copied', message: `${ring.length} samples`, timeoutMs: 2000 }))} />
        <IconButton icon="info" size="sm" active={help} title="Help: counters and leak hunting" onClick={() => setHelp(!help)} />
        <span className="kc-spacer" />
        <span className="pf-msg">{state}</span>
      </div>
      <div className="pf-scroll">
        {perf.message && perf.status !== 'sampling' && <div className="pf-msg">{perf.message}</div>}
        {!target && perf.status === 'idle' && ring.length === 0 && <div className="kc-empty"><b>No running session</b><span>Run or Debug your app (the window samples only while a session is running), or enter a PID above.</span></div>}
        {(ring.length > 0 || target) && (
          <>
            <div className="pf-stats">
              <div className="pf-card"><small>CPU {machine ? '(machine)' : '(per core)'}</small><b>{num(cpu)} %</b></div>
              <div className="pf-card"><small>Working set</small><b>{mb(ring.last(1))}</b></div>
              <div className="pf-card"><small>Private bytes</small><b>{mb(ring.last(2))}</b></div>
              <div className="pf-card"><small>Threads</small><b>{num(ring.last(3), 0)}</b></div>
              <div className="pf-card"><small>Processes</small><b>{perf.procs.length || 'n/a'}</b></div>
            </div>
            <div className="pf-charts">
              <div className="pf-chart"><LineChart ring={ring} version={perf.version} windowMs={windowMs} title="CPU" unit="%" series={[{ idx: 0, label: 'CPU', color: C[0] }]} fixedMax={machine ? 100 : undefined} minMax={machine ? undefined : 100} /></div>
              <div className="pf-chart"><LineChart ring={ring} version={perf.version} windowMs={windowMs} title="Memory" unit="MB" series={[{ idx: 1, label: 'WS', color: C[1] }, { idx: 2, label: 'Private', color: C[2] }]} minMax={64} /></div>
            </div>
            {perf.procs.length > 1 && (
              <details><summary className="pf-msg">Process tree ({perf.procs.length})</summary>
                <table className="pf-table"><thead><tr><th>PID</th><th>Name</th><th>CPU %</th><th>Working set</th></tr></thead>
                  <tbody>{perf.procs.map((p) => <tr key={p.pid}><td>{p.pid}</td><td>{p.name}</td><td>{num(p.cpu / (machine ? perf.cpuCount : 1))}</td><td>{mb(p.workingSet / 1048576)}</td></tr>)}</tbody></table>
              </details>
            )}
          </>
        )}

        <h4 className="pf-h">.NET counters (System.Runtime)</h4>
        {!counters.tool?.available ? (
          <div className="pf-help">dotnet-counters was not found. It is optional; the charts above do not need it.
            <div style={{ marginTop: 6 }}><Button onClick={() => void installCounters((l) => console.debug('[dotnet-counters]', l)).then((ok) => notify({ kind: ok ? 'success' : 'error', title: ok ? 'dotnet-counters installed' : 'dotnet-counters installation failed', message: ok ? 'Portable copy in <data>/tools/dotnet-counters' : 'Check the .NET SDK version or pin a version in settings.', timeoutMs: 6000 }))}>Install (portable)</Button></div></div>
        ) : (
          <>
            <div className="kc-toolbar" style={{ padding: 0 }}>
              <Button disabled={!app || perf.status === 'ended'} onClick={() => (counters.running ? void stopCounters() : app && void startCounters(app.pid))}>{counters.running ? 'Stop counters' : 'Start counters'}</Button>
              <Select value={procOverride} onChange={setProcOverride} options={[{ value: 'auto', label: app ? `Auto: ${app.name} (${app.pid})` : 'Auto' }, ...perf.procs.map((p) => ({ value: String(p.pid), label: `${p.name} (${p.pid})` }))]} aria-label="Process for counters" />
              <span className="pf-msg">dotnet-counters {counters.tool.version} · {counters.tool.mode}</span>
            </div>
            {counters.message && <div className="pf-msg">{counters.message}</div>}
            {(counters.running || cRing.length > 0) && (
              <>
                <div className="pf-stats">{METRICS.map((m) => <div key={m.key} className="pf-card"><small>{m.label}</small><b>{num(cVal(m.key), m.kind === 'rate' ? 0 : 1)} <span className="pf-msg">{m.unit}</span></b>{m.kind === 'rate' && <small>total {num(counters.totals[m.key], 0)}</small>}</div>)}</div>
                <div className="pf-charts">
                  <div className="pf-chart"><LineChart ring={cRing} version={counters.version} windowMs={windowMs} title="GC heap · allocation rate" unit="MB · MB/s" series={[{ idx: idx('heap'), label: 'Heap', color: C[0] }, { idx: idx('alloc'), label: 'Alloc', color: C[1] }]} minMax={8} /></div>
                  <div className="pf-chart"><LineChart ring={cRing} version={counters.version} windowMs={windowMs} title="Collections per interval" unit="count" series={[{ idx: idx('gen0'), label: 'Gen0', color: C[2] }, { idx: idx('gen1'), label: 'Gen1', color: C[1] }, { idx: idx('gen2'), label: 'Gen2', color: C[3] }]} minMax={4} decimals={0} /></div>
                  <div className="pf-chart"><LineChart ring={cRing} version={counters.version} windowMs={windowMs} title="Exceptions · lock contention" unit="per interval" series={[{ idx: idx('exceptions'), label: 'Exc', color: C[3] }, { idx: idx('lock'), label: 'Lock', color: C[1] }]} minMax={4} decimals={0} /></div>
                  <div className="pf-chart"><LineChart ring={cRing} version={counters.version} windowMs={windowMs} title="Thread pool" unit="" series={[{ idx: idx('tpQueue'), label: 'Queue', color: C[0] }, { idx: idx('tpThreads'), label: 'Threads', color: C[2] }]} minMax={4} decimals={0} /></div>
                </div>
              </>
            )}
          </>
        )}
        {help && (
          <div className="pf-help">
            <b>About these numbers.</b> CPU, working set and private bytes are read from the operating system for the whole process tree of the session (so <code>dotnet run</code> shows the app and its host). They are sampled only while this window is open and a session runs.<br />
            <b>Leak hunting.</b> Memory snapshots are out of scope here. If the working set climbs steadily after repeated actions, use an external tool: <code>dotnet-gcdump collect -p &lt;pid&gt;</code> (open the .gcdump in Visual Studio or PerfView), <code>dotnet-dump</code>, or Visual Studio’s Diagnostic Tools. Configure a shortcut in Settings ▸ Tools ▸ Performance Monitor.
            <div style={{ marginTop: 6 }}><Button onClick={() => void leak()}>Run leak-hunting tool</Button></div>
          </div>
        )}
      </div>
    </div>
  );
}
