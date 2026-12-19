import { useEffect, useMemo, useRef, useState } from 'react';
import { MATERIAL_CATALOG_JSON, FIXTURES, bigValidDocument } from './fixtures';
import { runAllChecks, type CheckSummary } from './selfChecks';
import { makeService } from './selfChecksService';
import { validateCatalogFile } from '../catalog/index';
import type { XamlElement } from '../parser/types';
import { Dropdown } from '@/ui/Select';

/** `#/dev/xaml` — fixtures, AST dump, completion-context inspector, timings and the self-check results. */
const box: React.CSSProperties = { background: '#1E1F22', border: '1px solid #393B40', borderRadius: 6, padding: 8, overflow: 'auto', fontFamily: 'JetBrains Mono, Consolas, monospace', fontSize: 12, whiteSpace: 'pre' };

function dump(el: XamlElement, depth: number, out: string[]): void {
  const attrs = el.attributes.map((a) => `${a.name.full}${a.hasEquals ? `=${a.quote}${a.value.length > 24 ? `${a.value.slice(0, 24)}…` : a.value}${a.terminated ? a.quote : ''}` : ''}`).join(' ');
  const flags = [el.selfClosing && 'self', el.unclosed && 'UNCLOSED', el.startTagUnterminated && 'OPEN-TAG', el.isPropertyElement && 'prop'].filter(Boolean).join(',');
  out.push(`${'  '.repeat(depth)}<${el.name.full}> [${el.range.start}..${el.range.end}]${flags ? ` {${flags}}` : ''} ${attrs}`);
  for (const c of el.children) if (out.length < 600) dump(c, depth + 1, out);
}

export default function XamlDev() {
  const [id, setId] = useState(FIXTURES[0].id);
  const [text, setText] = useState(FIXTURES[0].text);
  const [caret, setCaret] = useState(0);
  const [version, setVersion] = useState(0);
  const [checks, setChecks] = useState<CheckSummary | null>(null);
  const [extra, setExtra] = useState('');
  const area = useRef<HTMLTextAreaElement>(null);
  const svc = useMemo(() => makeService(), []);

  useEffect(() => {
    document.title = 'XAML dev';
    const t = setTimeout(() => setChecks(runAllChecks()), 50);
    return () => clearTimeout(t);
  }, []);

  const doc = useMemo(() => svc.parse(text, version + 1), [svc, text, version]);
  const ctx = useMemo(() => svc.context(doc, caret), [svc, doc, caret]);
  const completions = useMemo(() => svc.complete(doc, caret), [svc, doc, caret, version]);
  const hover = useMemo(() => svc.hover(doc, caret), [svc, doc, caret]);
  const diags = useMemo(() => svc.diagnose(doc), [svc, doc, version]);
  const ast = useMemo(() => {
    const out: string[] = [];
    for (const r of doc.roots) dump(r, 0, out);
    return out.join('\n');
  }, [doc]);
  const timing = useMemo(() => {
    const big = bigValidDocument(5000);
    const t0 = performance.now();
    const d = svc.parse(big, 0);
    return { lines: big.split('\n').length, parse: d.parseMs, total: performance.now() - t0 };
  }, [svc]);

  const loadExtra = (): void => {
    const f = validateCatalogFile(JSON.parse(MATERIAL_CATALOG_JSON), 'sample');
    if (typeof f === 'string') setExtra(f);
    else {
      svc.catalog.add(f);
      setExtra(`Loaded "${f.name}" — ${f.types?.length} types. Pick the "Third-party catalog sample" fixture.`);
      setVersion((v) => v + 1);
    }
  };
  const ctxInfo = ctx.kind === 'none' ? 'none' : JSON.stringify(ctx, (k, v) => (k === 'element' || k === 'parent' || k === 'attribute' || k === 'root' || k === 'open' || k === 'existing' ? (v ? (Array.isArray(v) ? v.map((e: XamlElement) => e.name?.full) : v.name?.full ?? '…') : null) : v), 1);
  const failed = checks?.results.filter((r) => !r.ok) ?? [];

  return (
    <div style={{ padding: 12, color: '#BCBEC4', background: '#2B2D30', minHeight: '100vh', display: 'grid', gap: 10, gridTemplateColumns: '1.2fr 1fr', alignContent: 'start' }}>
      <div style={{ gridColumn: '1 / -1', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <b>#/dev/xaml</b>
        <Dropdown value={id} onChange={(e) => { const f = FIXTURES.find((x) => x.id === e.target.value); if (f) { setId(f.id); setText(f.text); } }}>
          {FIXTURES.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
        </Dropdown>
        <button onClick={loadExtra}>Load sample third-party catalog</button>
        <span>{extra}</span>
        <span style={{ marginLeft: 'auto' }}>parse {doc.parseMs.toFixed(2)} ms · {doc.elements.length} elements · {doc.text.length} chars · 5k-line doc: {timing.parse.toFixed(1)} ms ({timing.lines} lines)</span>
      </div>
      <textarea
        ref={area} value={text} spellCheck={false} dir="auto" rows={26}
        onChange={(e) => { setText(e.target.value); setCaret(e.target.selectionStart); }}
        onSelect={(e) => setCaret((e.target as HTMLTextAreaElement).selectionStart)}
        style={{ ...box, whiteSpace: 'pre', resize: 'vertical', color: '#BCBEC4' }}
      />
      <div style={{ display: 'grid', gap: 8 }}>
        <div style={box}>{`caret ${caret} (line ${doc.lineIndex.positionAt(caret).line + 1}, col ${doc.lineIndex.positionAt(caret).col + 1})\ncontext: ${ctxInfo}\nhover: ${hover ? hover.markdown.slice(0, 220) : '—'}`}</div>
        <div style={{ ...box, maxHeight: 200 }}>{`completions (${completions.length}):\n${completions.slice(0, 40).map((c) => `${c.kind.padEnd(10)} ${c.label}${c.detail ? `   — ${c.detail}` : ''}`).join('\n')}`}</div>
        <div style={{ ...box, maxHeight: 160 }}>{`diagnostics (${diags.length}):\n${diags.slice(0, 40).map((d) => `${d.severity.padEnd(7)} @${d.range.start} ${d.code}: ${d.message}`).join('\n')}`}</div>
      </div>
      <div style={{ ...box, maxHeight: 320 }}>{`AST:\n${ast}`}</div>
      <div style={{ ...box, maxHeight: 320 }}>
        {checks
          ? `self-checks: ${checks.results.length - failed.length}/${checks.results.length} passed · catalog ${checks.catalogTypes} types · parse ${checks.perf.lines} lines ${checks.perf.ms.toFixed(1)} ms · big doc ${checks.perf.mbMs.toFixed(0)} ms\n${failed.map((r) => `FAIL [${r.group}] ${r.name}: ${r.detail}`).join('\n')}${failed.length ? '' : '\nall green ✔\n'}\n${checks.results.filter((r) => r.ok).map((r) => `ok   [${r.group}] ${r.name}`).join('\n')}`
          : 'running self-checks…'}
      </div>
    </div>
  );
}
