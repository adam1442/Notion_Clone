import { useEffect, useState } from 'react';
import { platform } from '@/app/services';
import { EditorService } from '@/features/editor/service/EditorService';
import { ConsoleView } from '@/features/run/ConsoleView';
import { dirname } from '@/platform/path';
import { Button } from '@/ui/Button';
import { writeClipboard } from '@/ui/clipboard';
import { newProfile } from './model';
import { loadProfile } from './profiles';
import { cancelPublish, smokeLastResult, zipLastResult } from './runner';
import { historyKey, loadHistory, publishLog, usePublish } from './store';
import { fmtBytes } from './summary';
import './publish.css';

const secs = (ms: number): string => `${(ms / 1000).toFixed(1)} s`;

export default function PublishPanel() {
  const s = usePublish();
  const [follow, setFollow] = useState(true);
  const [, tick] = useState(0);
  const running = s.status === 'running';

  useEffect(() => { void loadHistory(); }, []);
  // The only timer: a 1 s elapsed clock while a publish is running and this panel is mounted (visible).
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [running]);

  const elapsed = (s.endedAt ?? Date.now()) - s.startedAt;
  const errors = s.build.diagnostics.filter((d) => d.severity === 'error').slice(0, 30);
  const hist = s.history[historyKey(s.projectPath, s.profileName)] ?? [];
  const res = s.result;
  const zip = async (): Promise<void> => {
    const p = await loadProfile(s.projectPath, s.profileName).catch(() => newProfile(s.profileName));
    await zipLastResult(p);
  };

  if (s.status === 'idle') {
    return (
      <div className="pp-root"><div className="pp-empty">
        <p>No publish has run in this session.</p>
        <Button variant="primary" onClick={() => void import('@/actions/registry').then((m) => m.executeAction('project.publish'))}>Publish…</Button>
      </div></div>
    );
  }
  return (
    <div className="pp-root">
      <div className="pp-bar">
        <span className={`pp-badge ${s.status}`}>{running ? 'Publishing' : s.status === 'succeeded' ? 'Succeeded' : s.status === 'cancelled' ? 'Cancelled' : 'Failed'}</span>
        <b>{s.profileName}</b><span className="pp-dim">{s.projectPath.split('/').pop()} · {secs(elapsed)}</span>
        <span className="pp-grow" />
        {running && <Button onClick={() => void cancelPublish()}>Cancel</Button>}
        {!running && <Button onClick={() => void import('@/actions/registry').then((m) => m.executeAction('project.publish', { projectPath: s.projectPath }))}>Publish…</Button>}
        {res && <Button onClick={() => void platform().system.revealInOsExplorer(res.outDir)}>Open folder</Button>}
        {res && <Button onClick={() => void writeClipboard(res.outDir)}>Copy path</Button>}
        {res && <Button onClick={() => void zip()}>Create zip</Button>}
        {res && res.summary.exes.length > 0 && <Button onClick={() => void smokeLastResult()}>Smoke launch</Button>}
      </div>
      <div className="pp-phases">
        {s.phases.map((p, i) => <span key={p} className={`pp-phase${p === s.phase ? ' cur' : ''}${i < s.phases.indexOf(s.phase) ? ' done' : ''}`}>{p}</span>)}
        {running && <div className="pp-indet" />}
      </div>
      {s.message && <div className="pp-msg">{s.message}</div>}
      {errors.length > 0 && (
        <div className="pp-errors">
          {errors.map((d, i) => <div key={i} className="pp-err" onClick={() => d.file && void EditorService.openFile(d.file, { line: d.line ?? 1, column: d.column ?? 1 })}>✖ {d.code ? `${d.code}: ` : ''}{d.message}{d.file ? <span className="pp-dim"> — {d.file.split('/').pop()}{d.line ? `:${d.line}` : ''}</span> : null}</div>)}
        </div>
      )}
      {res && (
        <div className="pp-summary">
          <div><b>{res.summary.files}</b> files · <b>{fmtBytes(res.summary.bytes)}</b>{res.summary.truncated ? ' (scan capped)' : ''}
            {res.summary.exes[0] && <> · <b>{res.summary.exes[0].path}</b> {fmtBytes(res.summary.exes[0].size)}</>}
            {res.zipPath && <> · zip <b>{fmtBytes(res.zipBytes ?? 0)}</b></>}</div>
          <div className="pp-dim" dir="ltr">{res.outDir}{res.zipPath ? `  →  ${res.zipPath}` : ''}</div>
          {res.smoke && <div>{res.smoke}</div>}
          <table><thead><tr><th>Largest files</th><th>Size</th></tr></thead><tbody>{res.summary.largest.map((f) => <tr key={f.path}><td dir="ltr">{f.path}</td><td>{fmtBytes(f.size)}</td></tr>)}</tbody></table>
        </div>
      )}
      {hist.length > 0 && (
        <details className="pp-hist"><summary>History · {s.profileName} ({hist.length})</summary>
          <table><thead><tr><th>When</th><th>Time</th><th>Files</th><th>Size</th><th>Zip</th></tr></thead><tbody>{hist.map((h) => <tr key={h.at}><td>{new Date(h.at).toLocaleString()}</td><td>{secs(h.ms)}</td><td>{h.files}</td><td>{fmtBytes(h.bytes)}</td><td>{h.zipBytes ? fmtBytes(h.zipBytes) : '—'}</td></tr>)}</tbody></table>
        </details>
      )}
      <div className="pp-log"><ConsoleView source={publishLog.ring} version={s.rawVersion} follow={follow} onFollowChange={setFollow} cwd={s.projectPath ? dirname(s.projectPath) : undefined} emptyText="Waiting for output…" /></div>
    </div>
  );
}
