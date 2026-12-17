import { useMemo, useState } from 'react';
import { executeAction } from '@/actions/registry';
import { fileIndex, useFileIndexState } from '@/features/project/fileIndex';
import { useSearchMetrics } from '../controller';
import { MISS, MaskedPaths, TopK, prepareQuery, runFuzzySelfTests, scoreName, scoreWholePath } from '../fuzzy';
import { filesProvider } from '../providers/filesProvider';
import type { SearchResult } from '../types';

const DIRS = ['Core', 'App', 'Services', 'Models', 'Controllers', 'Views', 'Data', 'Utils', 'Tests', 'Infra'];
const NAMES = ['Program', 'FooClassService', 'UserRepository', 'OrderController', 'Startup', 'AppSettings', 'HttpClientFactory', 'Logger', 'Cache', 'Mapper', 'کتاب', 'سرویس_کاربر'];
const QUERIES = ['Prg', 'FCS', 'prog:12', 'src/App/Prog', 'کتاب', 'كتاب', 'ctrl', 'zzzz', 'u'];

export function generatePaths(n: number): string[] {
  const out = new Array<string>(n);
  for (let i = 0; i < n; i++) out[i] = `src/${DIRS[i % 10]}/${DIRS[(i * 7) % 10]}${i % 97}/${NAMES[i % NAMES.length]}${i}.cs`;
  return out;
}

interface BenchRow { q: string; median: number; max: number; hits: number }

export default function SearchDev() {
  const tests = useMemo(() => runFuzzySelfTests(), []);
  const [rows, setRows] = useState<BenchRow[]>([]);
  const [build, setBuild] = useState<number | null>(null);
  const [n, setN] = useState(100_000);
  const [q, setQ] = useState('');
  const [res, setRes] = useState<SearchResult[]>([]);
  const metrics = useSearchMetrics((s) => s.runs);
  const idx = useFileIndexState((s) => s);

  const bench = (): void => {
    const paths = generatePaths(n);
    const t0 = performance.now();
    const mp = new MaskedPaths(paths);
    mp.fill(paths.length);
    setBuild(performance.now() - t0);
    const out: BenchRow[] = [];
    for (const qs of QUERIES) {
      const pq = prepareQuery(qs);
      const runs: number[] = [];
      let hits = 0;
      for (let r = 0; r < 7; r++) {
        const s0 = performance.now();
        const top = new TopK(100);
        for (let i = 0; i < paths.length; i++) {
          const s = pq.pathLike ? scoreWholePath(pq, paths[i], mp.path[i]) : scoreName(pq, paths[i], mp.name[i]);
          if (s !== MISS) top.push(i, s, paths[i].length);
        }
        runs.push(performance.now() - s0);
        hits = top.idx.length;
      }
      runs.sort((a, b) => a - b);
      out.push({ q: qs, median: runs[3], max: runs[6], hits });
    }
    setRows(out);
  };
  const tryQuery = async (v: string): Promise<void> => {
    setQ(v);
    const ctl = new AbortController();
    await filesProvider.search(v, ctl.signal, (r) => setRes(r.slice(0, 15)), { includeNonProject: false, session: ctl.signal });
  };

  return (
    <div style={{ padding: 20, overflow: 'auto', height: '100vh', background: 'var(--bg-canvas)', color: 'var(--text)', fontSize: 13 }}>
      <h2>Search dev panel</h2>
      <p><a href="#/">← back</a> · <button className="fi-btn" onClick={() => void executeAction('search.everywhere')}>Open Search Everywhere</button> · <a href="#/dev/keymap">keymap dev</a></p>
      <h3>fuzzy.ts self-checks ({tests.filter((t) => t.ok).length}/{tests.length})</h3>
      <ul>{tests.map((t) => <li key={t.name} style={{ color: t.ok ? 'var(--ok)' : 'var(--error)' }}>{t.ok ? '✓' : '✗'} {t.name}{t.ok ? '' : ` — ${t.detail}`}</li>)}</ul>
      <h3>Benchmark (synthetic workspace)</h3>
      <label>Files: <input type="number" value={n} onChange={(e) => setN(Number(e.target.value))} className="fi-mini" /></label> <button className="fi-btn" onClick={bench}>Run benchmark</button>
      {build !== null ? <p>Mask build (once per index version, idle chunks in the app): {build.toFixed(1)} ms</p> : null}
      {rows.length ? <table cellPadding={4}><thead><tr><th align="left">query</th><th>median ms</th><th>max ms</th><th>hits (top-K)</th></tr></thead><tbody>{rows.map((r) => <tr key={r.q}><td>{r.q}</td><td align="right" style={{ color: r.median < 40 ? 'var(--ok)' : 'var(--warn)' }}>{r.median.toFixed(1)}</td><td align="right">{r.max.toFixed(1)}</td><td align="right">{r.hits}</td></tr>)}</tbody></table> : null}
      <h3>Files provider on the real index ({idx.state}, {idx.count.toLocaleString()} files, root {fileIndex.root || '—'})</h3>
      <input className="fw-input" value={q} placeholder="try: PrCs, Prg, prog:12, کتاب …" onChange={(e) => void tryQuery(e.target.value)} />
      <ol>{res.map((r) => <li key={r.id}>{r.title} <span style={{ color: 'var(--text-2)' }}>{r.detail}{r.line ? ` :${r.line}` : ''}</span></li>)}</ol>
      <h3>Search Everywhere metrics (last runs)</h3>
      <table cellPadding={4}><thead><tr><th align="left">query</th><th>tab</th><th>first result ms</th><th>total ms</th><th align="left">counts</th></tr></thead>
        <tbody>{metrics.map((m, i) => <tr key={i}><td>{m.query || '∅'}</td><td>{m.tab}</td><td align="right">{m.firstMs?.toFixed(0) ?? '—'}</td><td align="right">{m.totalMs?.toFixed(0) ?? '…'}</td><td>{JSON.stringify(m.counts)}</td></tr>)}</tbody></table>
    </div>
  );
}
