import { useEffect, useMemo, useState } from 'react';
import type { MouseEvent as ReactMouseEvent } from 'react';
import { IconButton } from '@/ui/IconButton';
import { Input } from '@/ui/Input';
import { Select } from '@/ui/Select';
import { UiIcon } from '@/ui/icons/UiIcon';
import { menuSeparator, showContextMenu } from '@/ui/menuStore';
import { copyGroup, createViewModelProperty, goToConverter, goToViewModel, openCandidate } from './actions';
import { explain, KIND_TITLE, titleOf } from './explanations';
import { findXamlCandidates, type XamlCandidate } from './linker';
import { clearAll, getRawLines, ignorePattern, isIgnored, listGroups, unignorePattern, useBindingErrors, type BindingGroup } from './store';
import '../dotnet/tools.css';
import './bindingErrors.css';

const MAX_ROWS = 500;
const time = (t: number): string => new Date(t).toLocaleTimeString(undefined, { hour12: false });

export default function BindingErrorsPanel() {
  const version = useBindingErrors((s) => s.version);
  const sessions = useBindingErrors((s) => s.sessions);
  const forwarded = useBindingErrors((s) => s.debugForwarded);
  const [filter, setFilter] = useState('');
  const [session, setSession] = useState('all');
  const [sev, setSev] = useState<'all' | 'error' | 'warning'>('all');
  const [showIgnored, setShowIgnored] = useState(false);
  const [raw, setRaw] = useState(false);
  const [sel, setSel] = useState<string | undefined>();
  const [cands, setCands] = useState<XamlCandidate[] | null>(null);

  const groups = useMemo(() => listGroups(), [version]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return groups.filter((g) => {
      if (!showIgnored && isIgnored(g.key)) return false;
      if (session !== 'all' && !g.counts[session]) return false;
      if (sev !== 'all' && g.severity !== sev) return false;
      if (!q) return true;
      return `${g.path} ${g.dataItemType} ${g.targetElement} ${g.targetName} ${g.targetProperty} ${g.message} ${g.converter}`.toLowerCase().includes(q);
    });
  }, [groups, filter, session, sev, showIgnored]);
  const current = shown.find((g) => g.key === sel);

  useEffect(() => {
    setCands(null);
    if (!current) return;
    let live = true;
    void findXamlCandidates(current).then((c) => live && setCands(c)).catch(() => live && setCands([]));
    return () => { live = false; };
  }, [current?.key, version === -1]); // eslint-disable-line react-hooks/exhaustive-deps

  const best = cands?.find((c) => c.confidence !== 'Low') ?? cands?.[0];
  const menu = (g: BindingGroup) => (e: ReactMouseEvent): void => {
    setSel(g.key);
    showContextMenu(e, [
      { id: 'xaml', label: 'Go to XAML Binding', run: () => void findXamlCandidates(g, 1).then((c) => c[0] && openCandidate(c[0])) },
      { id: 'vm', label: 'Go to ViewModel Type', disabled: !g.dataItemType, run: () => void goToViewModel(g) },
      { id: 'conv', label: 'Open Converter Source', disabled: !g.converter, run: () => void goToConverter(g) },
      menuSeparator('a'),
      { id: 'copy', label: 'Copy', run: () => copyGroup(g) },
      isIgnored(g.key) ? { id: 'unignore', label: 'Stop Ignoring This Pattern', run: () => unignorePattern(g.key) } : { id: 'ignore', label: 'Ignore This Pattern', run: () => ignorePattern(g.key) },
    ]);
  };

  return (
    <div className="kc-pane be-pane">
      <div className="kc-toolbar">
        <IconButton icon="trash" title="Clear All" size="sm" onClick={() => { clearAll(); setSel(undefined); }} />
        <IconButton icon="code" title={raw ? 'Show Grouped List' : 'Show Raw Lines'} size="sm" active={raw} onClick={() => setRaw(!raw)} />
        <IconButton icon="eye" title="Show Ignored Patterns" size="sm" active={showIgnored} onClick={() => setShowIgnored(!showIgnored)} />
        <span className="kc-sep" />
        <Select
          options={[{ value: 'all', label: 'All sessions' }, ...sessions.slice().reverse().map((s) => ({ value: s.id, label: `${s.title} · ${time(s.startedAt)} (${s.count})` }))]}
          value={session}
          onChange={setSession}
        />
        <Select options={[{ value: 'all', label: 'Errors + warnings' }, { value: 'error', label: 'Errors' }, { value: 'warning', label: 'Warnings' }]} value={sev} onChange={(v) => setSev(v as typeof sev)} />
        <span className="kc-spacer" />
        <Input className="kc-filter" placeholder="Filter (path, type, element…)" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter binding errors" />
      </div>
      {raw ? (
        <pre className="be-raw">{getRawLines().join('\n') || 'No raw binding lines captured.'}</pre>
      ) : shown.length === 0 ? (
        <div className="kc-empty">
          <b>{groups.length ? 'Nothing matches the filter' : 'No binding errors'}</b>
          <span>
            WPF reports binding failures to the debugger only. Run <b>Enable WPF Binding Error Output</b> (Find Action) once, then Run or Debug the app in Debug configuration.
            {forwarded ? ' Debug console forwarding was detected in this session.' : ''}
          </span>
        </div>
      ) : (
        <div className="be-body">
          <div className="be-list" role="grid" aria-label="Binding errors">
            <div className="be-row be-head" role="row">
              <span /><span>Error</span><span>Count</span><span>First</span><span>Last</span><span>Data item</span><span>Path</span>
            </div>
            {shown.slice(0, MAX_ROWS).map((g) => (
              <div
                key={g.key}
                role="row"
                className={`be-row${g.key === sel ? ' sel' : ''}${isIgnored(g.key) ? ' ign' : ''}`}
                onClick={() => setSel(g.key)}
                onDoubleClick={() => void findXamlCandidates(g, 1).then((c) => (c[0] ? openCandidate(c[0]) : goToViewModel(g)))}
                onContextMenu={menu(g)}
                data-tooltip={explain(g)}
                data-tooltip-side="top"
              >
                <UiIcon name={g.severity === 'error' ? 'error' : 'warning'} size={13} className={g.severity === 'error' ? 'kc-sev-error' : 'kc-sev-warning'} />
                <span className="be-msg">{titleOf({ ...g, level: 'Error', noise: false, raw: '' })}</span>
                <span>{g.count}</span>
                <span>{time(g.first)}</span>
                <span>{time(g.last)}</span>
                <span className="be-dim">{g.dataItemType || '—'}</span>
                <span className="be-dim">{g.path || '—'}</span>
              </div>
            ))}
            {shown.length > MAX_ROWS && <div className="be-more">Showing the {MAX_ROWS} most recent of {shown.length} patterns — narrow the filter.</div>}
          </div>
          {current && (
            <div className="be-detail">
              <div className="be-title">{KIND_TITLE[current.kind]} <span className="kc-badge">{current.number}</span> <span className="kc-badge">×{current.count}</span></div>
              <p className="be-explain">{explain(current)}</p>
              <div className="be-msgtext">{current.message}{current.inner ? ` — ${current.inner}` : ''}</div>
              <div className="be-actions">
                <button className="kc-chip" disabled={!best} onClick={() => best && void openCandidate(best)}>Go to XAML binding</button>
                <button className="kc-chip" disabled={!current.dataItemType} onClick={() => void goToViewModel(current)}>Go to ViewModel type</button>
                <button className="kc-chip" disabled={current.kind !== 'path-not-found' || !best} onClick={() => best && void createViewModelProperty(best)}>Create property in ViewModel</button>
                <button className="kc-chip" disabled={!current.converter} onClick={() => void goToConverter(current)}>Open converter</button>
                <button className="kc-chip" onClick={() => copyGroup(current)}>Copy</button>
                <button className="kc-chip" onClick={() => (isIgnored(current.key) ? unignorePattern(current.key) : ignorePattern(current.key))}>{isIgnored(current.key) ? 'Stop ignoring' : 'Ignore this pattern'}</button>
              </div>
              <div className="be-cands">
                <b>XAML candidates</b> {cands === null && <span className="be-dim">searching…</span>}
                {cands && cands.length === 0 && <span className="be-dim">none found (the XAML project service indexes open WPF projects only)</span>}
                {cands?.map((c) => (
                  <div key={`${c.file}:${c.offset}`} className="be-cand" onDoubleClick={() => void openCandidate(c)} data-tooltip={c.reasons.join(', ')} data-tooltip-side="top">
                    <span className={`be-conf be-${c.confidence.toLowerCase()}`}>{c.confidence}</span>
                    <span className="be-loc">{c.file.slice(c.file.lastIndexOf('/') + 1)}:{c.line}</span>
                    <code className="be-snip">{c.snippet}</code>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
