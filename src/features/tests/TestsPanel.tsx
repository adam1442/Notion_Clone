import { useEffect, useMemo, useRef, useState } from 'react';
import { EditorService } from '@/features/editor/service/EditorService';
import { IconButton } from '@/ui/IconButton';
import { UiIcon } from '@/ui/icons/UiIcon';
import { Select } from '@/ui/Select';
import { showContextMenu, type MenuItem } from '@/ui/menuStore';
import { notify } from '@/state/notifications.store';
import { TestCommands } from './commands';
import { debugSupport } from './debugTest';
import { watchProjects } from './discovery';
import { TestDetails } from './TestDetails';
import { StatusIcon } from './StatusIcon';
import { type Row, buildRows, FILTERS, formatMs, GROUPS } from './tree';
import { allEntries, countEntries, type GroupBy, type OutcomeFilter, useTests } from './store';
import './tests.css';
import { Dropdown } from '@/ui/Select';

const ROW_H = 22;
const copy = (t: string): void => void navigator.clipboard?.writeText(t).catch(() => undefined);

function phaseText(s: ReturnType<typeof useTests.getState>): string {
  const a = s.active;
  if (!a) return s.queue.length ? 'Queued…' : '';
  const q = s.queue.length ? ` (+${s.queue.length} queued)` : '';
  switch (a.phase) {
    case 'building': return `Building ${a.label}…${q}`;
    case 'waitingDebugger': return `Waiting for the test host…${q}`;
    case 'debugging': return `Debugging ${a.label}${q}`;
    default: return `Running ${a.label} — ${a.passed + a.failed + a.skipped}${a.expected ? ` / ${a.expected}` : ''}${q}`;
  }
}

export default function TestsPanel() {
  const state = useTests();
  const [multi, setMulti] = useState<string[]>([]);
  const [top, setTop] = useState(0);
  const [tab, setTab] = useState<'result' | 'output'>('result');
  const box = useRef<HTMLDivElement>(null);
  const [h, setH] = useState(400);

  useEffect(() => watchProjects(), []);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setH(el.clientHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const rows = useMemo(() => buildRows(state), [state.projects, state.results, state.group, state.filter, state.search, state.hidePassed, state.open]); // eslint-disable-line react-hooks/exhaustive-deps
  const entries = allEntries(state);
  const c = countEntries(state, entries);
  const busy = !!state.active || state.queue.length > 0;
  const discovering = Object.keys(state.busy).length > 0;
  const sel = rows.find((r) => r.id === state.selected);
  const dbg = debugSupport();
  const selectedKeys = (): string[] => {
    const ids = multi.length ? multi : state.selected ? [state.selected] : [];
    const set = new Set<string>();
    for (const r of rows.filter((x) => ids.includes(x.id))) r.keys.forEach((k) => set.add(k));
    return [...set];
  };
  const runSelected = (debug: boolean): void => {
    const keys = selectedKeys();
    if (!keys.length) return void notify({ kind: 'info', title: 'Unit Tests', message: 'Select a test, class or project first.', timeoutMs: 2500 });
    TestCommands.runKeys(keys, debug);
  };
  const toggle = (r: Row): void => useTests.setState((s) => ({ open: { ...s.open, [r.id]: !r.open } }));
  const goto = (r: Row): void => {
    const e = r.entry;
    if (e?.file) void EditorService.openFile(e.file, { line: e.line });
    else if (r.kind === 'class' && r.node.cls && r.node.project) {
      const loc = state.projects[r.node.project]?.classes[r.node.cls];
      if (loc) void EditorService.openFile(loc.file, { line: loc.line });
    }
  };
  const menu = (ev: React.MouseEvent, r: Row): void => {
    ev.preventDefault();
    useTests.setState({ selected: r.id });
    const hasSrc = !!r.entry?.file || (r.kind === 'class' && !!state.projects[r.node.project ?? '']?.classes[r.node.cls ?? '']);
    const items: MenuItem[] = [
      { id: 'run', label: 'Run', icon: 'run', disabled: busy && false, run: () => TestCommands.runNode(r.node, false) },
      { id: 'debug', label: dbg.ok ? 'Debug' : `Debug (unavailable: ${dbg.reason})`, icon: 'bug', disabled: !dbg.ok, run: () => TestCommands.runNode(r.node, true) },
      { id: 's1', label: '', separator: true },
      { id: 'src', label: 'Go to Source', disabled: !hasSrc, run: () => goto(r) },
      { id: 'cn', label: 'Copy Name', icon: 'copy', run: () => copy(r.entry?.id ?? r.node.cls ?? r.node.ns ?? r.label) },
      { id: 'cf', label: 'Copy Filter', run: () => copy(TestCommands.filterText(r.node)) },
      { id: 'so', label: 'Show Output', run: () => setTab('output') },
      { id: 'rt', label: 'Run in Terminal', icon: 'terminal', run: () => void runInTerminal(r) },
    ];
    showContextMenu(ev, items);
  };
  const onClick = (ev: React.MouseEvent, r: Row): void => {
    if (ev.ctrlKey || ev.metaKey) setMulti((m) => (m.includes(r.id) ? m.filter((x) => x !== r.id) : [...m, r.id]));
    else setMulti([]);
    useTests.setState({ selected: r.id });
    setTab('result');
  };
  const onKey = (ev: React.KeyboardEvent): void => {
    const i = rows.findIndex((r) => r.id === state.selected);
    const go = (n: number): void => { const r = rows[Math.max(0, Math.min(rows.length - 1, n))]; if (r) { useTests.setState({ selected: r.id }); ev.preventDefault(); } };
    if (ev.key === 'ArrowDown') go(i + 1);
    else if (ev.key === 'ArrowUp') go(i - 1);
    else if (ev.key === 'ArrowRight' && sel?.expandable && !sel.open) toggle(sel);
    else if (ev.key === 'ArrowLeft' && sel?.expandable && sel.open) toggle(sel);
    else if (ev.key === 'Enter' && sel) { ev.preventDefault(); if (ev.ctrlKey) TestCommands.runNode(sel.node); else goto(sel); }
  };

  const start = Math.max(0, Math.floor(top / ROW_H) - 6);
  const end = Math.min(rows.length, start + Math.ceil(h / ROW_H) + 12);
  const total = state.active?.expected || c.total;
  const done = state.active ? state.active.passed + state.active.failed + state.active.skipped : 0;

  return (
    <div className="kc-pane tests-pane">
      <div className="kc-toolbar">
        <IconButton icon="run" title="Run All Tests" size="sm" disabled={busy} onClick={() => void TestCommands.runAll()} />
        <IconButton icon="undo" title="Run Failed Tests" size="sm" disabled={busy || c.failed === 0} onClick={() => TestCommands.runFailed()} />
        <IconButton icon="check" title="Run Selected" size="sm" disabled={busy || !state.selected} onClick={() => runSelected(false)} />
        <IconButton icon="bug" title={dbg.ok ? 'Debug Selected' : `Debug Test unavailable — ${dbg.reason}`} size="sm" disabled={busy || !state.selected || !dbg.ok} onClick={() => runSelected(true)} />
        <IconButton icon="stop" title="Cancel (kills the test host tree)" size="sm" disabled={!busy && !discovering} onClick={() => TestCommands.cancel()} />
        <span className="kc-sep" />
        <IconButton icon="refresh" title="Refresh / Discover Tests (build + --list-tests)" size="sm" disabled={busy || discovering} onClick={() => void TestCommands.refresh()} />
        <IconButton icon="collapse-all" title="Collapse All" size="sm" onClick={() => useTests.setState({ open: Object.fromEntries(rows.filter((r) => r.expandable).map((r) => [r.id, false])) })} />
        <IconButton icon="expand-all" title="Expand All" size="sm" onClick={() => useTests.setState({ open: Object.fromEntries(rows.filter((r) => r.expandable).map((r) => [r.id, true])) })} />
        <span className="kc-sep" />
        <Select className="tests-sel" value={state.group} options={GROUPS.map((g) => ({ value: g.id, label: `Group: ${g.label}` }))} onChange={(v) => useTests.setState({ group: v as GroupBy })} />
        <Select className="tests-sel" value={state.filter} options={FILTERS.map((g) => ({ value: g.id, label: `Show: ${g.label}` }))} onChange={(v) => useTests.setState({ filter: v as OutcomeFilter })} />
        <input className="tests-search" dir="auto" placeholder="Search tests…" value={state.search} onChange={(e) => useTests.setState({ search: e.target.value })} />
        <span className="kc-spacer" />
        <span className="kc-badge tests-ok" title="Passed">✓ {c.passed}</span>
        <span className="kc-badge tests-bad" title="Failed">✗ {c.failed}</span>
        <span className="kc-badge" title="Skipped">⊘ {c.skipped}</span>
        <span className="kc-badge" title="Total tests / total duration">{c.total}{c.durationMs ? ` · ${formatMs(c.durationMs)}` : ''}</span>
      </div>
      <div className={`tests-progress${busy ? ' on' : ''}${busy && !total ? ' indeterminate' : ''}`} title={phaseText(state)}>
        <div style={{ width: total ? `${Math.min(100, (done / total) * 100)}%` : undefined }} className={c.failed || (state.active?.failed ?? 0) ? 'bad' : ''} />
      </div>
      {(busy || discovering) && <div className="tests-status">{busy ? phaseText(state) : 'Discovering tests…'}</div>}
      <div className="tests-body">
        <div className="tests-tree" ref={box} tabIndex={0} onKeyDown={onKey} onScroll={(e) => setTop(e.currentTarget.scrollTop)} role="tree" aria-label="Unit tests">
          {rows.length === 0 ? (
            <div className="kc-empty">
              <b>{discovering ? 'Scanning test projects…' : Object.keys(state.projects).length ? 'No tests match the filter' : 'No test projects found'}</b>
              <span>xUnit, NUnit and MSTest tests are found instantly from source (<code>[Fact]</code>, <code>[Test]</code>, <code>[TestMethod]</code>…). Use Refresh to reconcile with <code>dotnet test --list-tests</code>.</span>
            </div>
          ) : (
            <div style={{ height: rows.length * ROW_H, position: 'relative' }}>
              {rows.slice(start, end).map((r, i) => (
                <div
                  key={r.id}
                  role="treeitem"
                  aria-expanded={r.expandable ? r.open : undefined}
                  aria-selected={r.id === state.selected}
                  className={`tests-row${r.id === state.selected ? ' sel' : ''}${multi.includes(r.id) ? ' multi' : ''}`}
                  style={{ top: (start + i) * ROW_H, height: ROW_H, paddingLeft: 6 + r.depth * 14 }}
                  onClick={(e) => onClick(e, r)}
                  onDoubleClick={() => goto(r)}
                  onContextMenu={(e) => menu(e, r)}
                >
                  <span className="tests-chev" onClick={(e) => { e.stopPropagation(); if (r.expandable) toggle(r); }}>
                    {r.expandable && <UiIcon name={r.open ? 'chevron-down' : 'chevron-right'} size={12} />}
                  </span>
                  <StatusIcon outcome={r.outcome} />
                  <span className="tests-label" dir="auto" title={r.entry?.id ?? r.label}>{r.label}</span>
                  {r.sub && <span className="tests-sub" dir="auto">{r.sub}</span>}
                  {r.tfms && (
                    <Dropdown className="tests-tfm" title="Target framework (-f)" value={state.tfm[r.node.project ?? ''] ?? r.tfms[r.tfms.length - 1]} onClick={(e) => e.stopPropagation()} onChange={(e) => useTests.setState((s) => ({ tfm: { ...s.tfm, [r.node.project ?? '']: e.target.value } }))}>
                      {r.tfms.map((t) => <option key={t} value={t}>{t}</option>)}
                    </Dropdown>
                  )}
                  <span className="kc-spacer" />
                  {r.kind !== 'test' && r.kind !== 'row' && <span className="tests-count">{r.counters.failed ? <b className="tests-bad">✗{r.counters.failed} </b> : null}{r.counters.passed ? <span className="tests-ok">✓{r.counters.passed} </span> : null}{r.counters.total}</span>}
                  <span className="tests-dur">{formatMs(r.durationMs)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="tests-detail">
          <div className="tests-tabs">
            <button className={tab === 'result' ? 'on' : ''} onClick={() => setTab('result')}>Details</button>
            <button className={tab === 'output' ? 'on' : ''} onClick={() => setTab('output')}>Output</button>
          </div>
          {tab === 'output' ? <pre className="tests-output" dir="auto">{state.output.length ? `${state.outputTitle}\n${state.output.join('\n')}` : 'No output yet. Output of the last run appears here.'}</pre> : <TestDetails row={sel} />}
        </div>
      </div>
    </div>
  );
}

async function runInTerminal(r: Row): Promise<void> {
  const cmd = TestCommands.terminalCommand(r.node);
  if (!cmd) return;
  copy(cmd);
  try {
    const mod = await import('./runInTerminal');
    await mod.runInTerminal(cmd, useTests.getState().projects[r.node.project ?? '']?.dir);
  } catch {
    notify({ kind: 'info', title: 'Command copied', message: `${cmd}\nPaste it into the Terminal.`, timeoutMs: 5000 });
  }
}
