import { useMemo, useState } from 'react';
import { platform } from '@/app/services';
import { NuGetService } from '@/features/nuget/nugetService';
import { basename } from '@/platform/path';
import { notify } from '@/state/notifications.store';
import { Button } from '@/ui/Button';
import { ageText, useDeps, type CheckKind } from './depStore';
import { SEVERITY_RANK, type PkgEntry } from './dotnetList';

const KINDS: { id: Exclude<CheckKind, 'packages'>; title: string }[] = [{ id: 'vulnerable', title: 'Vulnerable' }, { id: 'outdated', title: 'Outdated' }, { id: 'deprecated', title: 'Deprecated' }];
const worst = (e: PkgEntry): number => Math.max(0, ...e.vulns.map((v) => SEVERITY_RANK[v.severity]));

export default function HealthView({ onUpdated }: { onUpdated(): void }) {
  const results = useDeps((s) => s.results);
  const log = useDeps((s) => s.log);
  const running = useDeps((s) => s.running);
  const [tab, setTab] = useState<(typeof KINDS)[number]['id']>('vulnerable');
  const res = results[tab];
  const outdated = results.outdated;
  const rows = useMemo(() => {
    const list = (res?.entries ?? []).filter((e) => (tab === 'vulnerable' ? e.vulns.length : tab === 'deprecated' ? !!e.deprecated : !!e.latest && e.latest !== e.resolved));
    return tab === 'vulnerable' ? [...list].sort((a, b) => worst(b) - worst(a) || a.id.localeCompare(b.id)) : [...list].sort((a, b) => a.id.localeCompare(b.id));
  }, [res, tab]);

  const fixFor = (e: PkgEntry): string | undefined => e.latest ?? outdated?.entries.find((o) => o.id === e.id && !!o.latest)?.latest;
  const update = async (e: PkgEntry): Promise<void> => {
    const v = fixFor(e);
    const ok = await NuGetService.update(e.project, e.id, v);
    notify(ok ? { kind: 'success', title: 'Dependencies', message: `${e.id} updated${v ? ` to ${v}` : ''} in ${basename(e.project)}. Re-run the check to refresh.`, timeoutMs: 5000 } : { kind: 'error', title: 'Dependencies', message: `Could not update ${e.id}. See the NuGet output.` });
    if (ok) onUpdated();
  };

  return (
    <div className="dp-health">
      <div className="dp-subtabs">
        {KINDS.map((k) => <button key={k.id} type="button" className={`dp-subtab${tab === k.id ? ' on' : ''}`} onClick={() => setTab(k.id)}>{k.title}{results[k.id] && !results[k.id]?.error ? ` (${(results[k.id]?.entries ?? []).filter((e) => (k.id === 'vulnerable' ? e.vulns.length : k.id === 'deprecated' ? !!e.deprecated : !!e.latest && e.latest !== e.resolved)).length})` : ''}</button>)}
        {res && <span className="dp-dim">checked {ageText(res.at)} (cached) · {res.target.split(/[\\/]/).pop()}</span>}
      </div>
      {!res && <div className="dp-empty">Not checked yet. Use “Check {tab}” above – checks are manual because they need a restore and network access.</div>}
      {res?.error && <div className="dp-error">{res.error}</div>}
      {res && !res.error && res.problems.length > 0 && <div className="dp-warn">{res.problems.slice(0, 5).join('\n')}</div>}
      {res && !res.error && (
        <table className="dp-table">
          <thead><tr><th>Package</th><th>Project</th><th>Resolved</th>{tab === 'vulnerable' && <><th>Severity</th><th>Advisory</th></>}{tab === 'deprecated' && <th>Reason / alternative</th>}<th>Suggested</th><th /></tr></thead>
          <tbody>
            {rows.map((e) => (
              <tr key={`${e.project}|${e.framework}|${e.id}|${e.transitive}`}>
                <td><code>{e.id}</code>{e.transitive && <span className="dp-badge">transitive</span>}</td>
                <td title={e.project}>{basename(e.project)}<span className="dp-dim"> {e.framework}</span></td>
                <td>{e.resolved ?? e.requested ?? ''}</td>
                {tab === 'vulnerable' && <>
                  <td>{[...new Set(e.vulns.map((v) => v.severity))].map((s) => <span key={s} className={`dp-sev ${s}`}>{s}</span>)}</td>
                  <td>{e.vulns.filter((v) => v.url).map((v, i) => <button key={i} type="button" className="dp-link" onClick={() => void platform().system.openExternal(v.url)}>{v.url.split('/').pop()}</button>)}</td>
                </>}
                {tab === 'deprecated' && <td>{e.deprecated?.reasons.join(', ')}{e.deprecated?.alternative ? ` → use ${e.deprecated.alternative}` : ''}</td>}
                <td>{fixFor(e) ?? (tab === 'deprecated' ? '' : 'latest')}</td>
                <td>{tab !== 'deprecated' && !e.transitive && <Button onClick={() => void update(e)}>Update</Button>}{e.transitive && <span className="dp-dim" title="Add a direct reference with a safe version to override a transitive package">pin directly</span>}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={8} className="dp-empty">Nothing found.</td></tr>}
          </tbody>
        </table>
      )}
      {(running || log.length > 0) && <pre className="dp-log">{log.join('\n')}</pre>}
    </div>
  );
}
