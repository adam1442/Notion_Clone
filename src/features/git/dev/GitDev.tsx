import { useMemo } from 'react';
import { GraphLayout } from '../graph/layout';
import { GraphCell } from '../log/GraphCell';
import { runGitSelfTests, TOPOLOGIES } from './selfTests';
import '../git.css';

/** `#/dev/git`: parser / graph / diff self-checks on captured sample outputs + visual graph topologies. */
export default function GitDev() {
  const checks = useMemo(() => runGitSelfTests(), []);
  const failed = checks.filter((c) => !c.ok).length;
  const layouts = useMemo(() => Object.entries(TOPOLOGIES).map(([name, commits]) => {
    const l = new GraphLayout();
    l.append(commits);
    return { name, commits, l };
  }), []);
  return (
    <div style={{ padding: 20, overflow: 'auto', height: '100vh', background: 'var(--bg-canvas)', color: 'var(--text)' }}>
      <h2 style={{ marginTop: 0 }}>Git dev — self-checks ({checks.length - failed}/{checks.length} pass)</h2>
      <div style={{ marginBottom: 20 }}>
        {checks.map((c) => (
          <div key={c.name} style={{ fontSize: 13, padding: '1px 0', color: c.ok ? 'var(--ok)' : 'var(--error)' }}>
            {c.ok ? '✔' : '✘'} {c.name}{c.detail ? ` — ${c.detail}` : ''}
          </div>
        ))}
      </div>
      <h3>Graph topologies (canvas strips, same renderer as the Log)</h3>
      <div style={{ display: 'flex', gap: 32, flexWrap: 'wrap' }}>
        {layouts.map(({ name, commits, l }) => (
          <div key={name} style={{ background: 'var(--bg-tool)', borderRadius: 8, padding: 10 }}>
            <div className="git-dim" style={{ marginBottom: 6 }}>{name} (width {l.maxWidth})</div>
            {commits.map((c, i) => (
              <div key={c.hash} style={{ display: 'flex', alignItems: 'center', gap: 8, height: 24 }}>
                {l.rows[i] && <GraphCell row={l.rows[i]} lanes={l.maxWidth} merge={c.parents.length > 1} />}
                <span className="git-hash">{c.hash}</span>
                <span className="git-dim">{c.parents.length ? `← ${c.parents.join(', ')}` : 'root'}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
