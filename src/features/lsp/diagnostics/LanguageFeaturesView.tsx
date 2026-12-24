import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { IconButton } from '@/ui/IconButton';
import { writeClipboard } from '@/ui/clipboard';
import { useFeatureTelemetry, clearTelemetry } from '../featureTelemetry';
import { useLanguageServerStatus } from '../stores/statusStore';
import { buildReport, reportToText, type FeatureReport } from './featureReport';

const cell = { padding: '2px 8px', verticalAlign: 'top', textAlign: 'left', borderBottom: '1px solid rgba(128,128,128,.2)' } as const;
const yes = (v: boolean): ReactNode => <b style={{ color: v ? 'var(--ok, #6a9955)' : 'var(--error, #f14c4c)' }}>{v ? 'yes' : 'no'}</b>;

/** Services ▸ Output ▸ Language Features: capability, registration, option and last-request state per feature. */
export default function LanguageFeaturesView() {
  const version = useFeatureTelemetry((s) => s.version);
  const state = useLanguageServerStatus((s) => s.state);
  const [report, setReport] = useState<FeatureReport | null>(null);
  const refresh = useCallback(() => void buildReport().then(setReport), []);
  useEffect(refresh, [refresh, version, state]);
  if (!report) return <div className="st-note" style={{ padding: 8 }}>Collecting…</div>;
  const s = report.server;
  return (
    <div style={{ overflow: 'auto', height: '100%', fontSize: 'var(--fs-small, 12px)' }}>
      <div className="kc-toolbar">
        <span>
          <b>{s.name}</b> [{s.profile}] v{s.version} — {s.running ? (s.ready ? 'ready' : 'loading project…') : 'not running'} · document: {report.document ? `${report.document.path.split('/').pop()} (${report.document.languageId})` : 'none'}
        </span>
        <span className="kc-spacer" />
        <IconButton icon="copy" title="Copy report" size="sm" onClick={() => void writeClipboard(reportToText(report))} />
        <IconButton icon="trash" title="Clear request history" size="sm" onClick={() => { clearTelemetry(); refresh(); }} />
      </div>
      <table style={{ borderCollapse: 'collapse', width: '100%' }}>
        <thead><tr>{['Feature', 'Server capability', 'Provider in Monaco', 'Monaco option / setting', 'Last requests (newest last, max 20)'].map((h) => <th key={h} style={cell}>{h}</th>)}</tr></thead>
        <tbody>
          {report.rows.map((f) => (
            <tr key={f.id}>
              <td style={cell}><b>{f.label}</b></td>
              <td style={cell}>
                {yes(f.advertised)}
                {f.caps.map((c) => <div key={c.method} style={{ opacity: 0.75 }}>{c.method}{c.static ? ' · static' : ''}{c.dynamic ? ' · dynamic' : ''}{!c.static && !c.dynamic ? ' · —' : ''}</div>)}
              </td>
              <td style={cell}>{f.provider ? <>{yes(f.provider.registered)} {f.provider.languages.join(', ')}<div style={{ opacity: 0.75 }}>{f.provider.note}</div></> : <span style={{ opacity: 0.6 }}>not registered yet</span>}</td>
              <td style={cell}><div className="st-mono">{f.editorOption}</div><div style={{ opacity: 0.8 }}>{f.setting}</div></td>
              <td style={cell}>
                {f.last.length === 0 ? <span style={{ opacity: 0.6 }}>no request yet</span> : f.last.slice(-6).map((q, i) => (
                  <div key={i} style={{ color: q.error ? 'var(--error, #f14c4c)' : undefined }}>
                    {new Date(q.t).toISOString().slice(14, 23)} {q.method.split('/').slice(1).join('/')} {q.params} · {q.ms} ms · {q.count ?? '–'} result(s){q.cancelled ? ' · cancelled' : q.error ? ` · ${q.error}` : ''}
                  </div>
                ))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="st-title" style={{ padding: '8px 8px 2px' }}>workspace/configuration requests ({report.configs.length})</div>
      <div className="st-mono" style={{ padding: '0 8px 8px' }}>
        {report.configs.length === 0 ? <span style={{ opacity: 0.6 }}>The server has not asked for configuration yet.</span> : report.configs.filter((c) => !c.known || /inlay|code_lens/.test(c.section)).map((c) => (
          <div key={c.section} style={{ whiteSpace: 'pre', opacity: c.known ? undefined : 0.75 }}>{c.known ? 'ok            ' : 'server default'} {c.section} = {JSON.stringify(c.value)}</div>
        ))}
        <div style={{ opacity: 0.6 }}>(inlay/code-lens keys and unanswered (server default) sections are listed; “Copy report” has everything.)</div>
      </div>
    </div>
  );
}
