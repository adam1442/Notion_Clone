import { useEffect, useMemo, useState } from 'react';
import { parseXaml } from '../../parser/parse';
import { colorPresentations, findXamlColors, parseWpfColor, toHex8 } from '../colors/model';
import { formatXaml } from '../format';
import { COLOR_SAMPLE, FORMAT_FIXTURES } from './fixtures';
import { runX3Checks, type X3Summary } from './selfChecks';
import { Dropdown } from '@/ui/Select';

const box: React.CSSProperties = { border: '1px solid rgba(128,128,128,.4)', borderRadius: 6, padding: 12, margin: '12px 0' };
const pre: React.CSSProperties = { margin: 0, padding: 8, overflow: 'auto', background: 'rgba(128,128,128,.12)', borderRadius: 4, fontSize: 12, whiteSpace: 'pre', maxHeight: 360 };

function Colors() {
  const [text, setText] = useState(COLOR_SAMPLE);
  const hits = useMemo(() => findXamlColors(parseXaml(text, 0)), [text]);
  return (
    <section id="xaml-colors" style={box}>
      <h2>XAML colors (#/dev/xaml-colors)</h2>
      <p>WPF reads <code>#AARRGGBB</code> (alpha first). CSS/Monaco read <code>#RRGGBBAA</code>. The table shows what the editor swatch uses.</p>
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={7} style={{ width: '100%', fontFamily: 'monospace' }} />
      <table style={{ marginTop: 8, borderCollapse: 'collapse' }}>
        <thead><tr><th>Swatch</th><th>Literal</th><th>Form</th><th>A R G B</th><th>#AARRGGBB</th><th>Picker offers</th></tr></thead>
        <tbody>
          {hits.map((h, i) => {
            const c = h.parsed.rgba;
            return (
              <tr key={i}>
                <td><span style={{ display: 'inline-block', width: 22, height: 14, border: '1px solid #888', background: `rgba(${c.r},${c.g},${c.b},${c.a / 255})` }} /></td>
                <td><code>{text.slice(h.range.start, h.range.end)}</code></td>
                <td>{h.parsed.form}</td>
                <td>{c.a} {c.r} {c.g} {c.b}</td>
                <td><code>{toHex8(c)}</code></td>
                <td><code>{colorPresentations(c, h.parsed).join('  ')}</code></td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p style={{ opacity: 0.7 }}>Check: <code>#80FF0000</code> → {JSON.stringify(parseWpfColor('#80FF0000')?.rgba)}</p>
    </section>
  );
}

function Formatter() {
  const [i, setI] = useState(0);
  const fx = FORMAT_FIXTURES[i];
  const r = useMemo(() => formatXaml(fx.text), [fx]);
  const again = r.ok ? formatXaml(r.text) : null;
  return (
    <section id="xaml-format" style={box}>
      <h2>XAML formatter (#/dev/xaml-format)</h2>
      <Dropdown value={i} onChange={(e) => setI(Number(e.target.value))}>{FORMAT_FIXTURES.map((f, k) => <option key={k} value={k}>{f.name}</option>)}</Dropdown>
      <p>{r.ok ? `OK · idempotent: ${again?.ok && again.text === r.text ? 'yes' : 'NO'}` : r.reason}</p>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <pre style={pre} dir="auto">{fx.text.replace(/\r/g, '␍')}</pre>
        <pre style={pre} dir="auto">{r.ok ? r.text.replace(/\r/g, '␍') : ''}</pre>
      </div>
    </section>
  );
}

export default function X3Dev() {
  const [s, setS] = useState<X3Summary | null>(null);
  useEffect(() => void runX3Checks().then(setS), []);
  const failed = s?.results.filter((r) => !r.ok) ?? [];
  return (
    <div style={{ padding: 16, height: '100vh', overflow: 'auto', fontFamily: 'system-ui', color: 'var(--fg, inherit)' }}>
      <h1>XAML productivity (X3)</h1>
      <section style={box}>
        <h2>Self-checks</h2>
        {!s ? 'running…' : <p>{s.results.length - failed.length}/{s.results.length} passed in {s.ms.toFixed(0)} ms</p>}
        {failed.map((r, k) => <pre key={k} style={pre}>[{r.group}] {r.name}: {r.detail}</pre>)}
        <ul>{s?.results.map((r, k) => <li key={k} style={{ color: r.ok ? 'inherit' : '#e5534b' }}>{r.ok ? '✓' : '✗'} [{r.group}] {r.name}</li>)}</ul>
      </section>
      <Colors />
      <Formatter />
    </div>
  );
}
