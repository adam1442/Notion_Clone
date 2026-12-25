import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { clearDapLog, dapEntries, dapSessions, isDapError, isDapPaused, setDapPaused, useDapLogVersion, type DapEntry } from './dapLog';
import { arrow, copyEntry, exportJsonl, stamp, toJsonl } from './dapLogExport';
import { writeClipboard } from '@/ui/clipboard';
import { DapLogDetail } from './DapLogDetail';
import { Dropdown } from '@/ui/Select';
import { observeResize } from '@/ui/observers';

const ROW = 20;
type Chip = 'request' | 'response' | 'event' | 'stderr';
const CHIPS: [Chip, string][] = [['request', 'Requests'], ['response', 'Responses'], ['event', 'Events'], ['stderr', 'Stderr']];
const chipOf = (e: DapEntry): Chip | undefined => e.kind === 'request' || e.kind === 'reverse' ? 'request' : e.kind === 'response' ? 'response' : e.kind === 'event' ? 'event' : e.kind === 'stderr' ? 'stderr' : undefined;

function highlight(text: string, q: string): ReactNode {
  if (!q) return text;
  const lower = text.toLowerCase(); const needle = q.toLowerCase(); const out: ReactNode[] = []; let at = 0; let i = lower.indexOf(needle);
  while (i >= 0 && out.length < 40) { if (i > at) out.push(text.slice(at, i)); out.push(<mark key={i}>{text.slice(i, i + needle.length)}</mark>); at = i + needle.length; i = lower.indexOf(needle, at); }
  out.push(text.slice(at));
  return out.map((x, k) => <Fragment key={k}>{x}</Fragment>);
}

export default function DapLogPanel() {
  const version = useDapLogVersion();
  const [chips, setChips] = useState<Record<Chip, boolean>>({ request: true, response: true, event: true, stderr: true });
  const [errorsOnly, setErrorsOnly] = useState(false);
  const [query, setQuery] = useState(''); const [command, setCommand] = useState(''); const [sessionSel, setSessionSel] = useState(0);
  const [selected, setSelected] = useState<number | undefined>(); const [follow, setFollow] = useState(true);
  const box = useRef<HTMLDivElement>(null); const [view, setView] = useState({ top: 0, h: 300 });
  const all = dapEntries(); const sessions = dapSessions(); const paused = isDapPaused();

  const commands = useMemo(() => [...new Set(all.filter((e) => e.kind !== 'stderr' && e.kind !== 'error').map((e) => e.name))].sort(), [version]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return all.filter((e) => {
      if (sessionSel && e.session !== sessionSel) return false;
      if (errorsOnly && !isDapError(e)) return false;
      const c = chipOf(e); if (c && !chips[c]) return false;
      if (command && e.name !== command) return false;
      return !q || e.name.toLowerCase().includes(q) || e.text.toLowerCase().includes(q);
    });
  }, [version, chips, errorsOnly, query, command, sessionSel]); // eslint-disable-line react-hooks/exhaustive-deps
  const counts = useMemo(() => { const m = new Map<number, number>(); for (const e of all) m.set(e.session, (m.get(e.session) ?? 0) + 1); return m; }, [version]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const el = box.current; if (!el) return;
    const measure = (): void => setView((v) => ({ ...v, h: el.clientHeight }));
    measure(); const ro = observeResize(el, measure); return () => ro.disconnect();
  }, []);
  useLayoutEffect(() => { const el = box.current; if (follow && el) el.scrollTop = el.scrollHeight; }, [rows.length, version, follow]);
  const onScroll = (): void => { const el = box.current; if (!el) return; setView({ top: el.scrollTop, h: el.clientHeight }); setFollow(el.scrollTop + el.clientHeight >= el.scrollHeight - 4); };

  const jump = useCallback((n: number) => {
    setSelected(n); setFollow(false);
    const i = rows.findIndex((e) => e.n === n); const el = box.current;
    if (i >= 0 && el) el.scrollTop = Math.max(0, i * ROW - el.clientHeight / 2);
  }, [rows]);
  const nextError = (): void => {
    const from = rows.findIndex((e) => e.n === selected);
    const hit = rows.slice(from + 1).find(isDapError) ?? rows.find(isDapError);
    if (hit) jump(hit.n);
  };

  const start = Math.max(0, Math.floor(view.top / ROW) - 4); const end = Math.min(rows.length, Math.ceil((view.top + view.h) / ROW) + 4);
  const entry = selected !== undefined ? rows.find((e) => e.n === selected) ?? all.find((e) => e.n === selected) : undefined;
  const q = query.trim();
  return (
    <div className="dl">
      <div className="dl-bar">
        <button onClick={() => setDapPaused(!paused)} title="Pause or resume capture">{paused ? '▶ Resume capture' : '⏸ Pause capture'}</button>
        <button onClick={() => { clearDapLog(); setSelected(undefined); }}>Clear</button>
        {CHIPS.map(([id, label]) => <button key={id} className={`dl-chip dl-chip-${id}${chips[id] ? ' on' : ''}`} aria-pressed={chips[id]} onClick={() => setChips({ ...chips, [id]: !chips[id] })}>{label}</button>)}
        <button className={`dl-chip dl-chip-error${errorsOnly ? ' on' : ''}`} aria-pressed={errorsOnly} onClick={() => setErrorsOnly(!errorsOnly)} title="Show only failed responses and errors">Errors only</button>
        <input className="dl-search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search messages…" aria-label="Search the protocol log" dir="auto" />
        <Dropdown value={command} onChange={(e) => setCommand(e.target.value)} aria-label="Filter by command or event"><option value="">All commands</option>{commands.map((c) => <option key={c} value={c}>{c}</option>)}</Dropdown>
        <Dropdown value={sessionSel} onChange={(e) => setSessionSel(Number(e.target.value))} aria-label="Debug session">
          <option value={0}>All sessions</option>
          {sessions.map((s) => <option key={s.id} value={s.id}>#{s.id} · {stamp(s.startedAt).slice(0, 8)} · {s.label} · {counts.get(s.id) ?? 0}</option>)}
        </Dropdown>
        <label className="dl-follow"><input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} /> Follow tail</label>
        <button onClick={nextError} disabled={!rows.some(isDapError)} title="Jump to the next failed response or error">Next error</button>
        <button onClick={() => void writeClipboard(toJsonl(rows))} disabled={!rows.length}>Copy all</button>
        <button onClick={() => void exportJsonl(rows)} disabled={!rows.length}>Export .jsonl</button>
        <span className="dl-dim">{rows.length === all.length ? `${all.length}` : `${rows.length} of ${all.length}`} messages{paused ? ' · capture paused' : ''}</span>
      </div>
      <div className="dl-main">
        <div className="dl-list" ref={box} onScroll={onScroll} role="listbox" aria-label="DAP messages">
          {!rows.length && <div className="dl-empty">{all.length ? 'No message matches the filters.' : 'No messages captured yet. Start a debug session; the log records every request, response, event and adapter stderr line (newest at the bottom).'}</div>}
          <div style={{ height: rows.length * ROW, position: 'relative' }}>
            {rows.slice(start, end).map((e, i) => (
              <div key={e.n} role="option" aria-selected={selected === e.n} className={`dl-row dl-${e.kind}${isDapError(e) ? ' dl-fail' : ''}${selected === e.n ? ' sel' : ''}`} style={{ top: (start + i) * ROW, height: ROW }}
                onClick={() => setSelected(e.n)} onDoubleClick={() => { if (e.reqN) jump(e.reqN); }} onContextMenu={(ev) => { ev.preventDefault(); void copyEntry(e); }} title={`${e.name}${e.message ? ` — ${e.message}` : ''}${e.reqN ? '\nDouble-click: go to request' : ''}\nRight-click: copy message`}>
                <span className="dl-c-time">{stamp(e.t)}</span><span className="dl-c-dir">{arrow(e)}</span><span className="dl-c-seq">{e.seq ?? ''}</span>
                <span className="dl-c-kind">{e.kind === 'reverse' ? 'reverse' : e.kind}</span><span className="dl-c-name">{highlight(e.name, q)}</span>
                <span className="dl-c-ok">{e.kind === 'response' ? (e.success ? '✓' : '✗') : ''}</span><span className="dl-c-lat">{e.latencyMs !== undefined ? `${e.latencyMs} ms` : ''}</span>
                <span className="dl-c-prev" dir="auto">{highlight(e.preview, q)}</span>
              </div>
            ))}
          </div>
        </div>
        <DapLogDetail entry={entry} onJump={jump} />
      </div>
    </div>
  );
}
