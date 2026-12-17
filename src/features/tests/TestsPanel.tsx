import { useMemo, useState } from 'react';
import { IconButton } from '@/ui/IconButton';
import { UiIcon } from '@/ui/icons/UiIcon';
import { findLinks } from '../run/logLinks';
import { openLogLink } from '../run/openLink';
import { discoverTests, rerunFailed, runTests, useTests } from './testsService';
import { summarize } from './trx';
import '../dotnet/tools.css';

export default function TestsPanel() {
  const { running, discovering, discovered, results, log, task } = useTests();
  const [sel, setSel] = useState<string | null>(null);
  const rows = useMemo(() => {
    const names = new Set([...discovered, ...Object.keys(results)]);
    return [...names].sort((a, b) => a.localeCompare(b)).slice(0, 3000);
  }, [discovered, results]);
  const s = summarize(Object.values(results));
  const busy = running || discovering;
  const detail = sel ? results[sel] : undefined;
  return (
    <div className="kc-pane">
      <div className="kc-toolbar">
        <IconButton icon="run" title="Run All Tests" size="sm" disabled={busy} onClick={() => void runTests()} />
        <IconButton icon="refresh" title="Rerun Failed Tests" size="sm" disabled={busy || s.failed === 0} onClick={() => void rerunFailed()} />
        <IconButton icon="search" title="Discover Tests" size="sm" disabled={busy} onClick={() => void discoverTests()} />
        <IconButton icon="stop" title="Stop" size="sm" disabled={!busy} onClick={() => void task?.cancel()} />
        <span className="kc-sep" />
        <span className="kc-badge"><UiIcon name="success" size={12} className="kc-sev-info" /> {s.passed}</span>
        <span className="kc-badge"><UiIcon name="error" size={12} className="kc-sev-error" /> {s.failed}</span>
        <span className="kc-badge">skipped {s.skipped}</span>
        <span className="kc-spacer" />
        <span className="kc-muted">{running ? 'Running…' : discovering ? 'Discovering…' : rows.length ? `${rows.length} tests` : ''}</span>
      </div>
      <div className="kc-nuget">
        <div className="kc-nuget-list">
          {rows.length === 0 && <div className="kc-empty"><b>{busy ? 'Working…' : 'No tests yet'}</b><span>Use <i>Discover Tests</i> (<code>dotnet test --list-tests</code>) or <i>Run All Tests</i>. Hover a row to run a single test.</span></div>}
          {rows.map((name) => {
            const t = results[name];
            return (
              <div key={name} className="kc-row" style={{ height: 24, background: sel === name ? 'var(--selection)' : undefined }} onClick={() => setSel(name)} onDoubleClick={() => void runTests([name])}>
                <UiIcon name={!t ? 'info' : t.outcome === 'Passed' ? 'success' : t.outcome === 'Failed' ? 'error' : 'info'} size={14} className={t?.outcome === 'Failed' ? 'kc-sev-error' : 'kc-sev-info'} />
                <span className="kc-msg">{name}</span>
                <span className="kc-loc">{t ? `${t.durationMs} ms` : 'not run'}</span>
                <IconButton icon="run" title={`Run ${name}`} size="sm" disabled={busy} onClick={(e) => { e.stopPropagation(); void runTests([name]); }} />
              </div>
            );
          })}
        </div>
        {(detail || (!rows.length && log.length > 0)) && (
          <div className="kc-nuget-detail" style={{ width: 420, fontFamily: 'var(--font-mono)', fontSize: 12, whiteSpace: 'pre-wrap' }}>
            {detail ? (
              <>
                <b>{detail.name}</b>
                <span>{detail.message ?? detail.outcome}</span>
                {detail.stack && detail.stack.split(/\r?\n/).map((l, i) => {
                  const link = findLinks(l).find((x) => x.kind === 'file');
                  return link ? <a key={i} className="kc-link" onClick={() => void openLogLink(link)}>{l}</a> : <span key={i}>{l}</span>;
                })}
              </>
            ) : log.map((l, i) => <span key={i}>{l}</span>)}
          </div>
        )}
      </div>
    </div>
  );
}
