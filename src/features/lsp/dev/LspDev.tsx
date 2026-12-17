import { useEffect, useReducer, useState, type CSSProperties } from 'react';
import { EditorService } from '@/features/editor/service/EditorService';
import { SAMPLE_ROOT } from '@/demo/constants';
import { LanguageServerManager } from '../LanguageServerManager';
import { useLanguageServerStatus } from '../stores/statusStore';
import { lspLogStore, useLspLog } from '../stores/logStore';
import { trafficStore } from '../stores/trafficStore';
import { LSP_SETTING_DEFS, getLspSettings } from '../settings';
import { runAllSelfTests, type TestGroup } from './selfTests';

const box: CSSProperties = { border: '1px solid var(--border, #3a3d41)', borderRadius: 6, padding: 10, marginBottom: 12, background: 'var(--panel-bg, #1e1f22)' };
const pre: CSSProperties = { margin: 0, maxHeight: 260, overflow: 'auto', fontFamily: 'var(--font-mono, monospace)', fontSize: 11, whiteSpace: 'pre-wrap', wordBreak: 'break-all' };
const btn: CSSProperties = { marginRight: 6, padding: '3px 10px', cursor: 'pointer' };

/** `#/dev/lsp` — server state, capabilities, traffic, latency, log and the self-test panels. */
export default function LspDev() {
  const st = useLanguageServerStatus();
  const logVersion = useLspLog((s) => s.version);
  const [, bump] = useReducer((x: number) => x + 1, 0);
  const [tests, setTests] = useState<TestGroup[] | null>(null);
  const [tracing, setTracing] = useState(trafficStore.enabled);

  useEffect(() => trafficStore.onChange.event(bump), []);
  useEffect(() => {
    const id = setInterval(bump, 1500);
    return () => clearInterval(id);
  }, []);
  useEffect(() => void runAllSelfTests().then(setTests), []);

  const toggleTrace = (): void => {
    trafficStore.enabled = !trafficStore.enabled;
    setTracing(trafficStore.enabled);
    if (LanguageServerManager.client) LanguageServerManager.client.conn.traceTraffic = trafficStore.enabled || getLspSettings().traceTraffic;
  };
  const hist = trafficStore.histogram();
  const maxCount = Math.max(1, ...hist.map((h) => h.count));
  const legend = st.capabilities?.semanticTokensProvider?.legend;
  const map = legend && LanguageServerManager.profile ? LanguageServerManager.profile.normalizeLegend(legend) : null;
  const logLines = lspLogStore.lines().slice(-150);
  void logVersion;

  return (
    <div style={{ padding: 16, height: '100vh', overflow: 'auto', background: 'var(--bg, #131416)', color: 'var(--fg, #dfe1e5)', fontSize: 12 }}>
      <h2 style={{ marginTop: 0 }}>Language Server — dev tools <a href="#/" style={{ fontSize: 12, marginLeft: 12 }}>← back to IDE</a></h2>
      <section style={box}>
        <b>State:</b> {st.state} · <b>Server:</b> {st.serverName ?? '—'} ({st.serverId ?? '—'}) · <b>pid:</b> {st.pid ?? '—'} · <b>retries:</b> {st.retries}
        {st.startedAt ? ` · up ${Math.round((Date.now() - st.startedAt) / 1000)} s` : ''}
        {st.progressMessage ? ` · ${st.progressMessage}` : ''}
        {st.error ? <div style={{ color: '#f66' }}>{st.error}</div> : null}
        <div style={{ marginTop: 8 }}>
          <button style={btn} onClick={() => void LanguageServerManager.restart()}>Restart</button>
          <button style={btn} onClick={() => void LanguageServerManager.stop()}>Stop</button>
          <button style={btn} onClick={() => void LanguageServerManager.ensureStarted(`${SAMPLE_ROOT}/src/App/Program.cs`)}>Start (demo workspace)</button>
          <button style={btn} onClick={() => LanguageServerManager.simulateCrash()}>Simulate crash</button>
          <button style={btn} onClick={toggleTrace}>{tracing ? 'Stop' : 'Start'} traffic trace</button>
          <button style={btn} onClick={() => { trafficStore.clear(); lspLogStore.clear(); }}>Clear</button>
          <button style={btn} onClick={() => { window.location.hash = '#/'; void EditorService.openFile(`${SAMPLE_ROOT}/src/App/Program.cs`); }}>Open demo Program.cs</button>
        </div>
      </section>

      <section style={box}>
        <b>Self tests</b>
        {!tests ? ' running…' : tests.map((g) => (
          <div key={g.group} style={{ marginTop: 6 }}>
            <div>{g.results.every((r) => r.ok) ? '✅' : '❌'} {g.group} ({g.results.filter((r) => r.ok).length}/{g.results.length})</div>
            {g.results.map((r) => <div key={r.name} style={{ marginLeft: 18, color: r.ok ? undefined : '#f66' }}>{r.ok ? '✓' : '✗'} {r.name}{r.detail ? ` — ${r.detail}` : ''}</div>)}
          </div>
        ))}
      </section>

      <section style={box}>
        <b>Request latency</b> (last 2000)
        <div style={{ display: 'flex', gap: 6, alignItems: 'flex-end', height: 70, margin: '8px 0' }}>
          {hist.map((h) => (
            <div key={h.label} style={{ textAlign: 'center', width: 54 }}>
              <div style={{ background: '#4a88c7', height: `${(h.count / maxCount) * 48}px`, minHeight: 1 }} title={`${h.count}`} />
              <div style={{ fontSize: 10 }}>{h.label}<br />{h.count}</div>
            </div>
          ))}
        </div>
        <table style={{ fontSize: 11 }}><tbody>
          {trafficStore.perMethod().slice(0, 12).map((m) => <tr key={m.method}><td style={{ paddingRight: 12 }}>{m.method}</td><td>{m.n}×</td><td style={{ paddingLeft: 8 }}>avg {m.avg.toFixed(1)} ms</td><td style={{ paddingLeft: 8 }}>max {m.max.toFixed(0)} ms</td></tr>)}
        </tbody></table>
      </section>

      <section style={box}>
        <b>Semantic legend mapping</b> {map ? `(${legend?.tokenTypes.length} server types, unmapped: ${map.unmapped.join(', ') || 'none'})` : '(server not running)'}
        {map && legend ? <pre style={pre}>{legend.tokenTypes.map((t, i) => `${t.padEnd(34)} → ${map.types[i] >= 0 ? map.types[i] : 'dropped'}`).join('\n')}</pre> : null}
      </section>

      <section style={box}>
        <b>Traffic</b> {tracing ? '(tracing)' : '(off — enable “traffic trace”)'}
        <pre style={pre}>{trafficStore.entries().slice(-120).map((e) => `${new Date(e.t).toISOString().slice(11, 23)} ${e.dir === 'out' ? '→' : '←'} ${e.json.slice(0, 220)}`).join('\n')}</pre>
      </section>

      <section style={box}>
        <b>Output log</b> (ring buffer, 5 000 lines)
        <pre style={pre}>{logLines.map((l) => `[${new Date(l.t).toISOString().slice(11, 23)}] ${l.level.padEnd(6)} ${l.text}`).join('\n')}</pre>
      </section>

      <details style={box}><summary><b>Server capabilities</b></summary><pre style={pre}>{JSON.stringify(st.capabilities ?? null, null, 2)}</pre></details>
      <details style={box}><summary><b>lsp.* settings</b> ({LSP_SETTING_DEFS.length} definitions)</summary><pre style={pre}>{JSON.stringify(getLspSettings(), null, 2)}</pre></details>
    </div>
  );
}
