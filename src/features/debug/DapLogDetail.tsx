import { useMemo, useState } from 'react';
import { entryByN, findResponseFor, isDapError, type DapEntry } from './dapLog';
import { arrow, copyEntry, copyPair, parseEntry, stamp } from './dapLogExport';

const PAGE = 100;
/** Collapsible pretty JSON; arrays/objects with many children are paged. */
function JsonNode({ k, v, depth }: { k?: string; v: unknown; depth: number }) {
  const isObj = v !== null && typeof v === 'object';
  const [open, setOpen] = useState(depth < 2); const [limit, setLimit] = useState(PAGE);
  const pad = { paddingLeft: depth * 12 };
  const key = k !== undefined ? <span className="dl-k">{k}: </span> : null;
  if (!isObj) {
    const text = typeof v === 'string' ? JSON.stringify(v.length > 2000 ? `${v.slice(0, 2000)}…` : v) : String(v);
    return <div className="dl-j" style={pad}>{key}<span className={`dl-t-${v === null ? 'null' : typeof v}`} dir="auto">{text}</span></div>;
  }
  const arr = Array.isArray(v); const entries: [string, unknown][] = arr ? (v as unknown[]).map((x, i) => [String(i), x]) : Object.entries(v as Record<string, unknown>);
  return (
    <div>
      <div className="dl-j dl-toggle" style={pad} onClick={() => setOpen(!open)}><span className="dl-tw">{open ? '▾' : '▸'}</span>{key}<span className="dl-dim">{arr ? `[${entries.length}]` : `{${entries.length}}`}</span></div>
      {open && entries.slice(0, limit).map(([ck, cv]) => <JsonNode key={ck} k={arr ? `[${ck}]` : ck} v={cv} depth={depth + 1} />)}
      {open && entries.length > limit && <div className="dl-j" style={{ paddingLeft: (depth + 1) * 12 }}><button className="dl-link" onClick={() => setLimit(limit + PAGE)}>… {entries.length - limit} more</button></div>}
    </div>
  );
}

export function DapLogDetail({ entry, onJump }: { entry?: DapEntry; onJump(n: number): void }) {
  const parsed = useMemo(() => (entry ? parseEntry(entry) : undefined), [entry]);
  if (!entry || !parsed) return <div className="dl-detail dl-empty">Select a message to inspect it.</div>;
  const req = entry.kind === 'response' && entry.reqN ? entryByN(entry.reqN) : undefined;
  const res = entry.kind === 'request' ? findResponseFor(entry.n) : undefined;
  return (
    <div className="dl-detail">
      <div className="dl-detail-head">
        <b className={isDapError(entry) ? 'dl-bad' : ''}>{arrow(entry)} {entry.name}</b>
        <span className="dl-dim"> {entry.kind}{entry.seq !== undefined ? ` · seq ${entry.seq}` : ''} · {stamp(entry.t)} · {entry.size} chars{entry.latencyMs !== undefined ? ` · ${entry.latencyMs} ms` : ''}{entry.truncated ? ' · truncated' : ''}</span>
        {entry.message && <div className="dl-bad" dir="auto">{entry.message}</div>}
      </div>
      <div className="dl-actions">
        <button onClick={() => void copyEntry(entry)}>Copy message</button>
        <button onClick={() => void copyPair(entry)} disabled={entry.kind !== 'request' && entry.kind !== 'response'}>Copy request + response</button>
        {req && <button onClick={() => onJump(req.n)}>Go to request</button>}
        {res && <button onClick={() => onJump(res.n)}>Go to response</button>}
        {entry.kind === 'request' && !res && <span className="dl-dim">no response yet</span>}
      </div>
      <div className="dl-body">{parsed.ok ? <JsonNode v={parsed.value} depth={0} /> : <pre className="dl-raw" dir="auto">{parsed.text}</pre>}</div>
    </div>
  );
}
