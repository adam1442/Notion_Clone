import { useMemo } from 'react';
import { platform } from '@/app/services';
import { Button } from '@/ui/Button';
import { Select } from '@/ui/Select';
import { UiIcon } from '@/ui/icons/UiIcon';
import { SEVERITIES } from './catalog';
import { promptText } from './ecDialogs';
import { effectiveEntries, removeKey, setKey, type EcSection } from './ecModel';

interface Props { sec: EcSection | undefined; glob: string | null; apply(fn: (t: string) => string): void }

const CATEGORIES = ['Design', 'Documentation', 'Globalization', 'Interoperability', 'Maintainability', 'Naming', 'Performance', 'Reliability', 'Security', 'Style', 'Usage'];
const DIAG = /^dotnet_diagnostic\.([^.]+)\.severity$/i;
const SEV_OPTS = [{ value: '', label: '(not set)' }, ...SEVERITIES.map((s) => ({ value: s, label: s })), { value: 'default', label: 'default' }];

const docUrl = (id: string): string | null => {
  const u = id.toUpperCase();
  if (/^CA\d+$/.test(u)) return `https://learn.microsoft.com/dotnet/fundamentals/code-analysis/quality-rules/${u.toLowerCase()}`;
  if (/^IDE\d+$/.test(u)) return `https://learn.microsoft.com/dotnet/fundamentals/code-analysis/style-rules/${u.toLowerCase()}`;
  if (/^CS\d+$/.test(u)) return `https://learn.microsoft.com/dotnet/csharp/language-reference/compiler-messages/cs${u.slice(2)}`;
  return null;
};

/** `dotnet_diagnostic.<ID>.severity`, `dotnet_analyzer_diagnostic.severity` and per-category defaults. */
export default function AnalyzerPage({ sec, glob, apply }: Props) {
  const entries = useMemo(() => (sec ? effectiveEntries(sec) : new Map()), [sec]);
  const diags = useMemo(() => [...entries.values()].filter((e) => DIAG.test(e.key)), [entries]);
  if (glob === null) return <div className="ec-empty">Select or add a section (for example <code>[*.cs]</code>) to edit analyzer severities.</div>;
  const val = (k: string): string => entries.get(k.toLowerCase())?.value.toLowerCase() ?? '';
  const put = (key: string, v: string): void => apply((t) => (v ? setKey(t, glob, key, v) : removeKey(t, glob, key)));

  const add = async (): Promise<void> => {
    const id = await promptText({ title: 'Configure a diagnostic', label: 'Diagnostic id (e.g. CA1707, IDE0005, CS8618)', ok: 'Add', suggestions: ['CA1707', 'CA2007', 'CA1822', 'IDE0005', 'IDE0051', 'CS1591'], validate: (v) => (/^[A-Za-z]{1,6}\d{3,5}$/.test(v) ? null : 'Expected letters followed by digits') });
    if (id) put(`dotnet_diagnostic.${id.toUpperCase()}.severity`, 'suggestion');
  };

  return (
    <div className="ec-analyzers">
      <p className="ec-note">These severities are read by the compiler/analyzers after the file is saved; the language server reloads its analysis on the file change.{' '}
        <button type="button" className="ec-link" onClick={() => void import('@/actions/registry').then((m) => m.executeAction('diagnostics.openSettings'))}>Open diagnostics appearance settings</button></p>
      <div className="ec-sub"><h4>Defaults</h4></div>
      <div className="ec-grid2">
        <label>All analyzer diagnostics</label>
        <Select value={val('dotnet_analyzer_diagnostic.severity')} options={SEV_OPTS} onChange={(v) => put('dotnet_analyzer_diagnostic.severity', v)} aria-label="dotnet_analyzer_diagnostic.severity" />
        {CATEGORIES.map((c) => {
          const key = `dotnet_analyzer_diagnostic.category-${c}.severity`;
          return [<label key={`${c}l`}>Category: {c}</label>, <Select key={c} value={val(key)} options={SEV_OPTS} onChange={(v) => put(key, v)} aria-label={key} />];
        })}
      </div>
      <div className="ec-sub"><h4>Per-diagnostic severities</h4><Button onClick={() => void add()}>Add diagnostic…</Button></div>
      <table className="ec-table">
        <thead><tr><th>Id</th><th>Severity</th><th /><th /></tr></thead>
        <tbody>
          {diags.map((e) => {
            const id = DIAG.exec(e.key)?.[1] ?? e.key;
            const url = docUrl(id);
            return (
              <tr key={e.lkey}>
                <td><code>{id}</code></td>
                <td><Select value={e.value.toLowerCase()} options={SEV_OPTS.slice(1)} onChange={(v) => put(e.key, v)} aria-label={`${id} severity`} /></td>
                <td>{url && <button type="button" className="ec-link" onClick={() => void platform().system.openExternal(url)}>docs</button>}</td>
                <td><button type="button" className="ec-icon" title="Remove (back to default)" onClick={() => apply((t) => removeKey(t, glob, e.key))}><UiIcon name="trash" size={14} /></button></td>
              </tr>
            );
          })}
          {!diags.length && <tr><td colSpan={4} className="ec-empty">No dotnet_diagnostic entries in [{glob}].</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
